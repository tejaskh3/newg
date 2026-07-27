import { Injectable, Logger } from '@nestjs/common';
import { YoutubeTranscript } from 'youtube-transcript';
import type { Source } from '@prisma/client';
import { config } from '../common/config';
import { fetchWithTimeout, hoursAgo, mapLimit, settle, truncate } from '../common/util';
import type { RawItem } from './rss.service';

interface SearchResponse {
  items?: {
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      channelTitle?: string;
    };
  }[];
}

/**
 * YouTube via the official Data API for metadata and the caption track for
 * content. We never scrape rendered youtube.com — it's fragile and against
 * ToS, and the caption endpoint gives cleaner text anyway.
 *
 * Quota math for a nightly personal run: search.list is 100 units per call,
 * one call per channel. Six channels = 600 units against a 10,000/day free
 * quota. Comfortable.
 */
@Injectable()
export class YoutubeService {
  private readonly log = new Logger(YoutubeService.name);

  async fetchAll(sources: Source[]): Promise<RawItem[]> {
    if (!config.youtube.enabled) {
      this.log.warn('YOUTUBE_API_KEY not set — skipping YouTube ingestion');
      return [];
    }

    const usable = sources.filter((s) => s.channelId);
    const cutoff = hoursAgo(config.pipeline.lookbackHours);

    const perChannel = await mapLimit(usable, 3, (source) =>
      settle(`YouTube ${source.slug}`, () => this.fetchChannel(source, cutoff), this.log),
    );

    const videos = perChannel.flatMap((r) => r ?? []);

    // Transcripts are per-video and independently failable — plenty of Indian
    // news videos have no caption track at all. Those keep their description.
    const withTranscripts = await mapLimit(videos, config.pipeline.fetchConcurrency, async (v) => {
      const transcript = await settle(
        `transcript ${v.externalId}`,
        () => this.transcript(v.externalId),
        this.log,
      );
      return transcript ? { ...v, fullText: transcript } : v;
    });

    const withText = withTranscripts.filter((v) => v.fullText).length;
    this.log.log(`YouTube: ${videos.length} videos, ${withText} with transcripts`);
    return withTranscripts;
  }

  private async fetchChannel(source: Source, cutoff: Date): Promise<RawItem[]> {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.searchParams.set('key', config.youtube.apiKey);
    url.searchParams.set('channelId', source.channelId!);
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('order', 'date');
    url.searchParams.set('type', 'video');
    url.searchParams.set('publishedAfter', cutoff.toISOString());
    url.searchParams.set('maxResults', String(config.pipeline.maxVideosPerChannel));

    const res = await fetchWithTimeout(url.toString());
    if (!res.ok) {
      throw new Error(`search.list HTTP ${res.status}: ${truncate(await res.text(), 200)}`);
    }

    const body = (await res.json()) as SearchResponse;

    return (body.items ?? [])
      .filter((i) => i.id?.videoId && i.snippet?.title)
      .map((i) => ({
        sourceId: source.id,
        externalId: i.id!.videoId!,
        url: `https://www.youtube.com/watch?v=${i.id!.videoId}`,
        title: i.snippet!.title!,
        author: i.snippet?.channelTitle ?? source.name,
        publishedAt: i.snippet?.publishedAt ? new Date(i.snippet.publishedAt) : new Date(),
        summary: i.snippet?.description ?? undefined,
      }));
  }

  private async transcript(videoId: string): Promise<string | null> {
    // Try Hindi first (most Indian political commentary), fall back to English,
    // then to whatever the default track is.
    for (const lang of ['hi', 'en', undefined]) {
      try {
        const chunks = await YoutubeTranscript.fetchTranscript(
          videoId,
          lang ? { lang } : undefined,
        );
        if (chunks.length) {
          const text = chunks.map((c) => c.text).join(' ');
          return truncate(text, config.pipeline.transcriptCharLimit);
        }
      } catch {
        // try the next language
      }
    }
    return null;
  }
}
