import { Injectable, Logger } from '@nestjs/common';
import type { Item, Source } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hoursAgo } from '../common/util';
import { RssService, type RawItem } from './rss.service';
import { ArticleService } from './article.service';
import { YoutubeService } from './youtube.service';
import { RedditService } from './reddit.service';

export interface IngestResult {
  items: (Item & { source: Source })[];
  stats: {
    news: number;
    youtube: number;
    reddit: number;
    extracted: number;
  };
}

@Injectable()
export class IngestService {
  private readonly log = new Logger(IngestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rss: RssService,
    private readonly articles: ArticleService,
    private readonly youtube: YoutubeService,
    private readonly reddit: RedditService,
  ) {}

  /**
   * Pull everything from the last lookback window, enrich it, and persist.
   * Returns the full working set for this run — including items ingested by
   * an earlier run today, so a re-run doesn't lose yesterday-evening's news.
   */
  async run(): Promise<IngestResult> {
    const sources = await this.prisma.source.findMany({ where: { active: true } });
    const byKind = (kind: string) => sources.filter((s) => s.kind === kind);

    // Three independent networks — no reason to serialise them.
    const [news, videos, threads] = await Promise.all([
      this.rss.fetchAll(byKind('news')),
      this.youtube.fetchAll(byKind('youtube')),
      this.reddit.fetchAll(byKind('reddit')),
    ]);

    const persistedNews = await this.persist(news);

    // Only extract full text for articles we don't already have text for.
    const needExtraction = persistedNews
      .filter((i) => !i.fullText)
      .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
      .map((i) => ({ id: i.id, url: i.url }));

    const extracted = await this.articles.extractMany(needExtraction);

    await Promise.all(
      [...extracted.entries()].map(([id, fullText]) =>
        this.prisma.item.update({ where: { id }, data: { fullText } }),
      ),
    );

    await this.persist([...videos, ...threads]);

    const items = await this.prisma.item.findMany({
      where: { publishedAt: { gte: hoursAgo(24 * 2) }, source: { active: true } },
      include: { source: true },
      orderBy: { publishedAt: 'desc' },
    });

    const stats = {
      news: news.length,
      youtube: videos.length,
      reddit: threads.length,
      extracted: extracted.size,
    };
    this.log.log(`Ingest complete: ${JSON.stringify(stats)}`);

    return { items, stats };
  }

  /** Idempotent upsert on (sourceId, externalId) so re-runs don't duplicate. */
  private async persist(raw: RawItem[]): Promise<Item[]> {
    const saved: Item[] = [];

    for (const item of raw) {
      const record = await this.prisma.item.upsert({
        where: {
          sourceId_externalId: {
            sourceId: item.sourceId,
            externalId: item.externalId,
          },
        },
        // Never overwrite a good extraction with a null on re-run.
        update: {
          title: item.title,
          summary: item.summary,
          score: item.score,
          ...(item.fullText ? { fullText: item.fullText } : {}),
        },
        create: {
          sourceId: item.sourceId,
          externalId: item.externalId,
          url: item.url,
          title: item.title,
          author: item.author,
          publishedAt: item.publishedAt,
          summary: item.summary,
          fullText: item.fullText,
          score: item.score,
        },
      });
      saved.push(record);
    }

    return saved;
  }
}
