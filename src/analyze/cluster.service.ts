import { Injectable, Logger } from '@nestjs/common';
import type { Item, Source } from '@prisma/client';
import { config } from '../common/config';
import { truncate } from '../common/util';
import { LlmService } from './llm.types';
import { ClusterSchema } from './schemas';

export type ItemWithSource = Item & { source: Source };

export interface Cluster {
  rank: number;
  title: string;
  oneLine: string;
  whyItMatters: string;
  items: ItemWithSource[];
}

const SYSTEM = `You are the editor of a daily briefing for one busy, politically engaged Indian citizen.

Your job in this step is triage, not analysis. From a day's worth of headlines across outlets of every leaning, identify the distinct events that matter and group all coverage of each event together.

Rules:
- Cluster by EVENT, not by theme. "Parliament passes the X Bill" and "Opposition walks out over the X Bill" are the same event. "Two unrelated corruption cases" are two events.
- Rank by what changes a citizen's understanding of how they are governed: policy that takes effect, institutional shifts, court rulings with precedent, verified accountability findings. Rank down: personality spats, poll speculation, outrage cycles with no underlying decision, celebrity news.
- An event covered by only one outlet can still rank highly if it is substantive. Do not use volume of coverage as a proxy for importance — a story every outlet chased may be the day's noise.
- Include YouTube and forum items in the cluster they discuss, even when their titles are loose or sensational.
- Titles must be neutral and specific. Not "Massive uproar in Parliament" — "Opposition MPs suspended during debate on electoral bill".
- Every itemRef you emit must be one of the ref ids given to you. Never invent one.`;

@Injectable()
export class ClusterService {
  private readonly log = new Logger(ClusterService.name);

  constructor(private readonly llm: LlmService) {}

  /**
   * Ask the model to group the day's items into events and rank them.
   *
   * We hand it titles + short snippets only, not full bodies: clustering is a
   * "what is this about" judgement, and full text here would be ~10x the
   * tokens for no better grouping. Full text arrives in the framing stage.
   */
  async cluster(items: ItemWithSource[]): Promise<Cluster[]> {
    if (items.length === 0) return [];

    const refs = new Map<string, ItemWithSource>();
    const lines: string[] = [];

    const prefix: Record<string, string> = { news: 'n', youtube: 'y', reddit: 'r' };
    const counters: Record<string, number> = { news: 0, youtube: 0, reddit: 0 };

    for (const item of items) {
      const kind = item.source.kind;
      const ref = `${prefix[kind] ?? 'x'}${++counters[kind]}`;
      refs.set(ref, item);

      const snippet = truncate(item.summary ?? item.fullText, 260);
      lines.push(
        `[${ref}] (${kind}/${item.source.leaning}) ${item.source.name} — ${item.title}` +
          (snippet ? `\n    ${snippet}` : ''),
      );
    }

    const prompt = [
      `Here is today's coverage. Each line is: [ref] (kind/leaning) outlet — headline.`,
      '',
      lines.join('\n'),
      '',
      `Identify the ${config.pipeline.topicCount} most important distinct events and return them ranked 1..${config.pipeline.topicCount}.`,
      `Assign every relevant ref to its event. Items that belong to no important event are simply left out.`,
    ].join('\n');

    const result = await this.llm.structured({
      label: 'cluster',
      system: SYSTEM,
      prompt,
      schema: ClusterSchema,
      maxTokens: 16000,
    });

    const clusters = result.topics
      .map((topic) => ({
        rank: topic.rank,
        title: topic.title,
        oneLine: topic.oneLine,
        whyItMatters: topic.whyItMatters,
        // Silently drop hallucinated refs rather than failing the run.
        items: topic.itemRefs
          .map((ref) => refs.get(ref))
          .filter((i): i is ItemWithSource => Boolean(i)),
      }))
      .filter((t) => t.items.length > 0)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, config.pipeline.topicCount)
      .map((t, i) => ({ ...t, rank: i + 1 }));

    const dropped =
      result.topics.reduce((n, t) => n + t.itemRefs.length, 0) -
      clusters.reduce((n, c) => n + c.items.length, 0);
    if (dropped > 0) this.log.warn(`Dropped ${dropped} unresolvable item refs`);

    this.log.log(`Clustered ${items.length} items into ${clusters.length} topics`);
    return clusters;
  }
}
