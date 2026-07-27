import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { IngestService } from '../ingest/ingest.service';
import { ClusterService } from '../analyze/cluster.service';
import { FramingService } from '../analyze/framing.service';
import { LlmService } from '../analyze/llm.types';
import { assertLlmKey, config } from '../common/config';
import { istDateString, settle } from '../common/util';

export interface PipelineResult {
  date: string;
  status: 'ok' | 'failed';
  topicCount: number;
  error?: string;
}

@Injectable()
export class PipelineService {
  private readonly log = new Logger(PipelineService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ingest: IngestService,
    private readonly cluster: ClusterService,
    private readonly framing: FramingService,
    private readonly llm: LlmService,
  ) {}

  @Cron(config.cron, { name: 'nightly-digest' })
  async nightly(): Promise<void> {
    if (!config.cronEnabled) return;
    await settle('nightly digest', () => this.run(), this.log);
  }

  /**
   * ingest → cluster → frame → persist.
   *
   * Re-running for the same date replaces that date's topics. That's
   * deliberate: while iterating on prompts you want `npm run digest` to be
   * safe to hammer, not to accumulate five copies of the same day.
   */
  async run(): Promise<PipelineResult> {
    if (this.running) throw new Error('A digest run is already in progress');

    // Check credentials before the ~60s ingest, not after it.
    assertLlmKey();
    this.running = true;

    const date = istDateString();
    const started = Date.now();

    const digest = await this.prisma.digest.upsert({
      where: { date },
      update: { status: 'pending', error: null },
      create: { date, status: 'pending' },
    });

    // Wipe prior topics for this date — cascades to framings and joins.
    await this.prisma.topic.deleteMany({ where: { digestId: digest.id } });

    try {
      this.log.log(
        `=== Digest ${date}: using ${this.llm.providerName} (${this.llm.modelName}) ===`,
      );
      this.log.log(`=== Digest ${date}: ingesting ===`);
      const { items, stats } = await this.ingest.run();

      if (items.length === 0) {
        throw new Error(
          'No items ingested. Check network access and that sources are seeded (`npm run db:seed`).',
        );
      }

      this.log.log(`=== Digest ${date}: clustering ${items.length} items ===`);
      const clusters = await this.cluster.cluster(items);

      if (clusters.length === 0) {
        throw new Error('Clustering produced no topics');
      }

      this.log.log(`=== Digest ${date}: framing ${clusters.length} topics ===`);

      // Sequential on purpose. These are big calls, and a rate-limit error
      // three topics in is more annoying than an extra minute of wall clock.
      for (const cluster of clusters) {
        const analysis = await this.framing.analyze(cluster);

        const sourceCounts = new Map<string, number>();
        for (const item of cluster.items) {
          if (item.source.kind === 'reddit') continue;
          const key = item.source.leaning;
          sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
        }

        await this.prisma.topic.create({
          data: {
            digestId: digest.id,
            rank: cluster.rank,
            title: cluster.title,
            oneLine: cluster.oneLine,
            whyItMatters: cluster.whyItMatters,
            neutralSummary: analysis.neutralSummary,
            disputedFacts: JSON.stringify(analysis.disputedFacts),
            publicSentiment: analysis.publicSentiment || null,
            framings: {
              create: analysis.framings.map((f) => ({
                leaning: f.leaning,
                reasoning: f.reasoning,
                emphasis: JSON.stringify(f.emphasis),
                omissions: JSON.stringify(f.omissions),
                steelman: f.steelman,
                sourceCount: sourceCounts.get(f.leaning) ?? 0,
              })),
            },
            items: {
              create: cluster.items.map((item) => ({ itemId: item.id })),
            },
          },
        });

        this.log.log(`  ✓ ${cluster.rank}. ${cluster.title}`);
      }

      const elapsed = Math.round((Date.now() - started) / 1000);
      await this.prisma.digest.update({
        where: { id: digest.id },
        data: {
          status: 'ok',
          stats: JSON.stringify({ ...stats, topics: clusters.length, elapsedSec: elapsed }),
        },
      });

      this.log.log(`=== Digest ${date} complete: ${clusters.length} topics in ${elapsed}s ===`);
      return { date, status: 'ok', topicCount: clusters.length };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.prisma.digest.update({
        where: { id: digest.id },
        data: { status: 'failed', error: message },
      });
      this.log.error(`Digest ${date} failed: ${message}`);
      return { date, status: 'failed', topicCount: 0, error: message };
    } finally {
      this.running = false;
    }
  }
}
