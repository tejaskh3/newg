import 'reflect-metadata';
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { ALL_SOURCES } from '../sources/registry';

/**
 * Idempotent. Re-run after editing the registry — it updates leanings and
 * feed URLs in place and never orphans the items already attached to a source.
 */
async function main() {
  const prisma = new PrismaClient();

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const source of ALL_SOURCES) {
    // A YouTube entry with no channelId is a placeholder — don't seed it.
    if (source.kind === 'youtube' && !source.channelId) {
      console.log(`  skip ${source.slug} (no channelId)`);
      skipped++;
      continue;
    }

    const existing = await prisma.source.findUnique({ where: { slug: source.slug } });

    await prisma.source.upsert({
      where: { slug: source.slug },
      update: {
        name: source.name,
        kind: source.kind,
        leaning: source.leaning,
        feedUrl: source.feedUrl ?? null,
        channelId: source.channelId ?? null,
        subreddit: source.subreddit ?? null,
        active: source.active ?? true,
      },
      create: {
        slug: source.slug,
        name: source.name,
        kind: source.kind,
        leaning: source.leaning,
        feedUrl: source.feedUrl ?? null,
        channelId: source.channelId ?? null,
        subreddit: source.subreddit ?? null,
        active: source.active ?? true,
      },
    });

    existing ? updated++ : created++;
  }

  // Sources dropped from the registry are deactivated, not deleted — their
  // items stay attached to past digests, they just stop being fetched.
  const slugs = ALL_SOURCES.map((s) => s.slug);
  const retired = await prisma.source.updateMany({
    where: { slug: { notIn: slugs }, active: true },
    data: { active: false },
  });
  if (retired.count) console.log(`  retired ${retired.count} source(s) no longer in the registry`);

  const counts = await prisma.source.groupBy({
    by: ['kind', 'leaning'],
    _count: true,
    where: { active: true },
  });

  console.log(`\nSeeded: ${created} created, ${updated} updated, ${skipped} skipped\n`);
  for (const c of counts.sort((a, b) => a.kind.localeCompare(b.kind))) {
    console.log(`  ${c.kind.padEnd(8)} ${c.leaning.padEnd(7)} ${c._count}`);
  }
  console.log('');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
