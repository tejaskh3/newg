import type { DigestDto } from './digest.service';
import { LEANING_LABELS, type Leaning } from '../sources/registry';

/**
 * Terminal / markdown rendering.
 *
 * The layout is part of the argument. Order per topic:
 *   1. what happened (shared facts)
 *   2. where sources contradict each other on fact
 *   3. how each side reasons — side by side, equally weighted, labelled
 *   4. what the public is arguing about
 *   5. the actual links
 *
 * The neutral summary comes first because you need the facts to evaluate the
 * framings — but it's the shortest section on the page, and the framings get
 * identical structure and space so no side reads as the default.
 */

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  underline: '\x1b[4m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

const LEANING_COLOR: Record<string, string> = {
  left: ANSI.blue,
  right: ANSI.yellow,
  center: ANSI.green,
  other: ANSI.magenta,
};

export function renderMarkdown(digest: DigestDto): string {
  const out: string[] = [];

  out.push(`# Daily briefing — ${digest.date}`);
  out.push('');
  out.push(
    `_${digest.topics.length} topics · generated ${new Date(digest.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST_`,
  );
  out.push('');
  out.push('---');
  out.push('');

  for (const topic of digest.topics) {
    out.push(`## ${topic.rank}. ${topic.title}`);
    out.push('');
    out.push(`**${topic.oneLine}**`);
    out.push('');
    out.push(`### What happened`);
    out.push(topic.neutralSummary);
    out.push('');
    out.push(`**Why it matters.** ${topic.whyItMatters}`);
    out.push('');

    if (topic.disputedFacts.length) {
      out.push(`### Where sources contradict each other`);
      for (const fact of topic.disputedFacts) out.push(`- ${fact}`);
      out.push('');
    }

    if (topic.framings.length) {
      out.push(`### How each side is reading it`);
      out.push('');
      for (const f of topic.framings) {
        const label = LEANING_LABELS[f.leaning as Leaning] ?? f.leaning;
        out.push(`#### ${label}  _(${f.sourceCount} source${f.sourceCount === 1 ? '' : 's'})_`);
        out.push('');
        out.push(`*The reasoning:* ${f.reasoning}`);
        out.push('');
        if (f.emphasis.length) {
          out.push(`*Foregrounds:*`);
          for (const e of f.emphasis) out.push(`  - ${e}`);
          out.push('');
        }
        if (f.omissions.length) {
          out.push(`*Leaves out:*`);
          for (const o of f.omissions) out.push(`  - ${o}`);
          out.push('');
        }
        out.push(`*Strongest form of this case:* ${f.steelman}`);
        out.push('');
      }
    }

    if (topic.publicSentiment) {
      out.push(`### What people are arguing about`);
      out.push(topic.publicSentiment);
      out.push('');
    }

    out.push(`<details><summary>Sources (${topic.sources.length})</summary>`);
    out.push('');
    for (const s of topic.sources) {
      out.push(`- \`${s.leaning}\` **${s.name}** — [${s.title}](${s.url})`);
    }
    out.push('');
    out.push('</details>');
    out.push('');
    out.push('---');
    out.push('');
  }

  return out.join('\n');
}

export function renderTerminal(digest: DigestDto): string {
  const out: string[] = [];
  const rule = ANSI.dim + '─'.repeat(76) + ANSI.reset;

  out.push('');
  out.push(`${ANSI.bold}DAILY BRIEFING · ${digest.date}${ANSI.reset}`);
  out.push(`${ANSI.dim}${digest.topics.length} topics${ANSI.reset}`);
  out.push('');

  for (const topic of digest.topics) {
    out.push(rule);
    out.push('');
    out.push(`${ANSI.bold}${topic.rank}. ${topic.title}${ANSI.reset}`);
    out.push(`${ANSI.dim}${wrap(topic.oneLine, 76)}${ANSI.reset}`);
    out.push('');
    out.push(wrap(topic.neutralSummary, 76));
    out.push('');
    out.push(`${ANSI.cyan}Why it matters.${ANSI.reset} ${wrap(topic.whyItMatters, 76)}`);
    out.push('');

    if (topic.disputedFacts.length) {
      out.push(`${ANSI.red}${ANSI.bold}Sources contradict each other on:${ANSI.reset}`);
      for (const fact of topic.disputedFacts) out.push(`  ${ANSI.red}!${ANSI.reset} ${wrap(fact, 72, 4)}`);
      out.push('');
    }

    for (const f of topic.framings) {
      const color = LEANING_COLOR[f.leaning] ?? '';
      const label = LEANING_LABELS[f.leaning as Leaning] ?? f.leaning;
      out.push(`${color}${ANSI.bold}▌ ${label.toUpperCase()}${ANSI.reset} ${ANSI.dim}(${f.sourceCount})${ANSI.reset}`);
      out.push(`  ${wrap(f.reasoning, 72, 2)}`);
      if (f.emphasis.length) {
        out.push(`  ${ANSI.dim}foregrounds:${ANSI.reset}`);
        for (const e of f.emphasis) out.push(`    · ${wrap(e, 70, 6)}`);
      }
      if (f.omissions.length) {
        out.push(`  ${ANSI.dim}leaves out:${ANSI.reset}`);
        for (const o of f.omissions) out.push(`    · ${wrap(o, 70, 6)}`);
      }
      out.push(`  ${ANSI.dim}steelman:${ANSI.reset} ${wrap(f.steelman, 70, 2)}`);
      out.push('');
    }

    if (topic.publicSentiment) {
      out.push(`${ANSI.magenta}${ANSI.bold}▌ PUBLIC DISCUSSION${ANSI.reset}`);
      out.push(`  ${wrap(topic.publicSentiment, 72, 2)}`);
      out.push('');
    }

    out.push(`${ANSI.dim}Sources:${ANSI.reset}`);
    for (const s of topic.sources.slice(0, 12)) {
      out.push(`  ${ANSI.dim}[${s.leaning}]${ANSI.reset} ${s.name}: ${ANSI.underline}${s.url}${ANSI.reset}`);
    }
    if (topic.sources.length > 12) {
      out.push(`  ${ANSI.dim}… and ${topic.sources.length - 12} more${ANSI.reset}`);
    }
    out.push('');
  }

  out.push(rule);
  return out.join('\n');
}

function wrap(text: string, width: number, indent = 0): string {
  const pad = ' '.repeat(indent);
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);

  return lines.join(`\n${pad}`);
}
