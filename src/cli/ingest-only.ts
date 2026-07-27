import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { IngestService } from '../ingest/ingest.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * `npm run ingest` — run the fetch/enrich stages only, no Claude calls.
 *
 * Use this to check coverage balance before spending tokens: if one leaning
 * has two items today, the framing comparison will be lopsided no matter how
 * good the prompt is.
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });

  try {
    const { items, stats } = await app.get(IngestService).run();
    const prisma = app.get(PrismaService);

    const sources = await prisma.source.findMany();
    const byId = new Map(sources.map((s) => [s.id, s]));

    const perLeaning = new Map<string, number>();
    for (const item of items) {
      const key = `${item.source.kind}/${item.source.leaning}`;
      perLeaning.set(key, (perLeaning.get(key) ?? 0) + 1);
    }

    const perSource = await prisma.item.groupBy({ by: ['sourceId'], _count: true });

    console.log('\n--- items in working set, by source ---');
    for (const row of perSource.sort((a, b) => b._count - a._count)) {
      const s = byId.get(row.sourceId);
      if (!s?.active) continue;
      console.log(
        `${String(row._count).padStart(4)}  ${s.kind.padEnd(8)} ${s.leaning.padEnd(7)} ${s.name}`,
      );
    }

    console.log('\n--- balance (what the framing stage will see) ---');
    for (const [key, count] of [...perLeaning].sort()) {
      console.log(`  ${key.padEnd(16)} ${count}`);
    }

    const withText = items.filter((i) => i.fullText).length;
    console.log(
      `\n${items.length} items in window · ${withText} with full text · ` +
        `fetched ${stats.news} news / ${stats.youtube} video / ${stats.reddit} reddit\n`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
