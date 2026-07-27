import { Injectable, Logger } from '@nestjs/common';
import Parser from 'rss-parser';
import type { Source } from '@prisma/client';
import { config } from '../common/config';
import { hoursAgo, mapLimit, settle } from '../common/util';

export interface RawItem {
  sourceId: string;
  externalId: string;
  url: string;
  title: string;
  author?: string;
  publishedAt: Date;
  summary?: string;
  fullText?: string;
  score?: number;
}

@Injectable()
export class RssService {
  private readonly log = new Logger(RssService.name);
  // A recognisably-browser UA: several Indian outlets 403 anything that
  // looks like a bot, including polite self-identifying ones.
  private readonly parser = new Parser({
    timeout: config.pipeline.requestTimeoutMs,
    headers: {
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 news-digest/0.1',
    },
  });

  /**
   * Pull every active news feed. Feeds that 404, time out, or serve malformed
   * XML are skipped with a warning — a nightly job that dies because one
   * outlet changed their CDN is a job you stop trusting.
   */
  async fetchAll(sources: Source[]): Promise<RawItem[]> {
    const cutoff = hoursAgo(config.pipeline.lookbackHours);

    const perFeed = await mapLimit(sources, config.pipeline.fetchConcurrency, (source) =>
      settle(`RSS ${source.slug}`, () => this.fetchFeed(source, cutoff), this.log),
    );

    const items = perFeed.flatMap((r) => r ?? []);
    this.log.log(`RSS: ${items.length} items from ${sources.length} feeds`);
    return items;
  }

  private async fetchFeed(source: Source, cutoff: Date): Promise<RawItem[]> {
    if (!source.feedUrl) return [];

    const feed = await this.parser.parseURL(source.feedUrl);
    const out: RawItem[] = [];

    for (const entry of feed.items ?? []) {
      const url = entry.link?.trim();
      const title = entry.title?.trim();
      if (!url || !title) continue;

      // Some Indian feeds omit pubDate entirely. Treat those as "now" rather
      // than dropping them — a missing timestamp shouldn't hide the story.
      const published = entry.isoDate ?? entry.pubDate;
      const publishedAt = published ? new Date(published) : new Date();
      if (Number.isNaN(publishedAt.getTime()) || publishedAt < cutoff) continue;

      out.push({
        sourceId: source.id,
        externalId: entry.guid ?? url,
        url,
        title,
        author: entry.creator ?? entry.author ?? undefined,
        publishedAt,
        summary: stripHtml(entry.contentSnippet ?? entry.content ?? ''),
      });

      if (out.length >= config.pipeline.maxItemsPerFeed) break;
    }

    return out;
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
