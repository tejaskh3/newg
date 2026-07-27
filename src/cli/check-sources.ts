import 'reflect-metadata';
import 'dotenv/config';
import Parser from 'rss-parser';
import { NEWS_SOURCES } from '../sources/registry';
import { mapLimit } from '../common/util';

/**
 * `npm run sources:check` — fetch every news feed and report what came back.
 *
 * Indian outlets migrate platforms without redirecting their old feed paths,
 * so a feed that worked last month may now serve an HTML shell or an empty
 * <rss> document. Both fail silently as "no items today". Run this whenever
 * a leaning looks suspiciously thin in a digest.
 */
async function main() {
  const parser = new Parser({
    timeout: 20000,
    headers: {
      'user-agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 news-digest/0.1',
    },
  });

  const rows = await mapLimit(NEWS_SOURCES, 5, async (source) => {
    const started = Date.now();
    try {
      const feed = await parser.parseURL(source.feedUrl!);
      const count = feed.items?.length ?? 0;
      const newest = feed.items?.[0]?.isoDate ?? feed.items?.[0]?.pubDate ?? null;
      return {
        source,
        ok: count > 0,
        count,
        newest,
        ms: Date.now() - started,
        error: count === 0 ? 'feed parsed but contained zero items' : null,
      };
    } catch (err) {
      return {
        source,
        ok: false,
        count: 0,
        newest: null,
        ms: Date.now() - started,
        error: err instanceof Error ? err.message.split('\n')[0] : String(err),
      };
    }
  });

  const byLeaning = new Map<string, { ok: number; total: number; items: number }>();

  console.log('');
  for (const row of rows) {
    const mark = row.ok ? '\x1b[32m ok \x1b[0m' : '\x1b[31mFAIL\x1b[0m';
    const age = row.newest
      ? `${Math.round((Date.now() - new Date(row.newest).getTime()) / 3600000)}h old`
      : '—';
    console.log(
      `[${mark}] ${row.source.leaning.padEnd(6)} ${row.source.name.padEnd(20)} ` +
        `${String(row.count).padStart(3)} items  ${age.padEnd(9)} ${row.ms}ms`,
    );
    if (row.error) console.log(`        ${'\x1b[2m'}${row.error}${'\x1b[0m'}`);

    const agg = byLeaning.get(row.source.leaning) ?? { ok: 0, total: 0, items: 0 };
    agg.total++;
    if (row.ok) agg.ok++;
    agg.items += row.count;
    byLeaning.set(row.source.leaning, agg);
  }

  console.log('\n--- coverage by leaning ---');
  for (const [leaning, agg] of [...byLeaning].sort()) {
    const warn = agg.ok === 0 ? '  \x1b[31m<- no working sources!\x1b[0m' : '';
    console.log(
      `  ${leaning.padEnd(7)} ${agg.ok}/${agg.total} feeds live, ${agg.items} items${warn}`,
    );
  }

  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n${rows.length - failed}/${rows.length} feeds healthy\n`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
