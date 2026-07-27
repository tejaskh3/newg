import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { istDateString } from '../common/util';

/** Shape returned by the API. Deliberately mobile-ready: flat JSON, no HTML,
 *  no assumptions about how it's rendered. */
export interface DigestDto {
  date: string;
  status: string;
  generatedAt: string;
  topics: {
    rank: number;
    title: string;
    oneLine: string;
    whyItMatters: string;
    neutralSummary: string;
    disputedFacts: string[];
    publicSentiment: string | null;
    framings: {
      leaning: string;
      reasoning: string;
      emphasis: string[];
      omissions: string[];
      steelman: string;
      sourceCount: number;
    }[];
    sources: {
      name: string;
      kind: string;
      leaning: string;
      title: string;
      url: string;
      publishedAt: string;
    }[];
  }[];
}

@Injectable()
export class DigestService {
  private readonly log = new Logger(DigestService.name);

  constructor(private readonly prisma: PrismaService) {}

  async today(): Promise<DigestDto> {
    return this.byDate(istDateString());
  }

  /** Most recent completed digest — what a client should actually poll, since
   *  "today" is empty until the nightly job has run. */
  async latest(): Promise<DigestDto> {
    const digest = await this.prisma.digest.findFirst({
      where: { status: 'ok' },
      orderBy: { date: 'desc' },
    });
    if (!digest) throw new NotFoundException('No completed digest yet. Run `npm run digest`.');
    return this.byDate(digest.date);
  }

  async byDate(date: string): Promise<DigestDto> {
    const digest = await this.prisma.digest.findUnique({
      where: { date },
      include: {
        topics: {
          orderBy: { rank: 'asc' },
          include: {
            framings: true,
            items: { include: { item: { include: { source: true } } } },
          },
        },
      },
    });

    if (!digest) throw new NotFoundException(`No digest for ${date}`);

    const leaningOrder = ['left', 'center', 'right', 'other'];

    return {
      date: digest.date,
      status: digest.status,
      generatedAt: digest.createdAt.toISOString(),
      topics: digest.topics.map((topic) => ({
        rank: topic.rank,
        title: topic.title,
        oneLine: topic.oneLine,
        whyItMatters: topic.whyItMatters,
        neutralSummary: topic.neutralSummary,
        disputedFacts: parseList(topic.disputedFacts),
        publicSentiment: topic.publicSentiment,
        framings: topic.framings
          .slice()
          .sort(
            (a, b) => leaningOrder.indexOf(a.leaning) - leaningOrder.indexOf(b.leaning),
          )
          .map((f) => ({
            leaning: f.leaning,
            reasoning: f.reasoning,
            emphasis: parseList(f.emphasis),
            omissions: parseList(f.omissions),
            steelman: f.steelman,
            sourceCount: f.sourceCount,
          })),
        sources: topic.items.map(({ item }) => ({
          name: item.source.name,
          kind: item.source.kind,
          leaning: item.source.leaning,
          title: item.title,
          url: item.url,
          publishedAt: item.publishedAt.toISOString(),
        })),
      })),
    };
  }

  async listDates(limit = 30): Promise<{ date: string; status: string; topics: number }[]> {
    const digests = await this.prisma.digest.findMany({
      orderBy: { date: 'desc' },
      take: limit,
      include: { _count: { select: { topics: true } } },
    });
    return digests.map((d) => ({
      date: d.date,
      status: d.status,
      topics: d._count.topics,
    }));
  }
}

function parseList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
