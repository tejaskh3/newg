import { Injectable, Logger } from '@nestjs/common';
import { truncate } from '../common/util';
import { LEANING_LABELS, type Leaning } from '../sources/registry';
import { LlmService } from './llm.types';
import { FramingSchema, type FramingOutput } from './schemas';
import type { Cluster, ItemWithSource } from './cluster.service';

/**
 * The system prompt is the product.
 *
 * The design constraint it encodes: research on exposure to opposing views
 * (Bail et al. 2018) found that passive or adversarial exposure can *increase*
 * polarisation. What appears to help is understanding how the other side
 * reasons; what backfires is a quote-battle that reads as a highlight reel of
 * the other side's worst takes. So the output is organised around reasoning
 * and steelmen, and the model is explicitly forbidden from the quote-battle
 * format.
 */
const SYSTEM = `You are analysing how different segments of the Indian press are covering a single event, for a reader who wants to form their own view rather than be handed one.

The reader can already see the headlines. What they cannot see is the reasoning underneath each outlet's framing. That is what you produce.

For each leaning present in the sources:

1. reasoning — Reconstruct the argument. What premise, priority, or value commitment makes this framing coherent to someone who holds it? Write about the position, never about the character or motives of the people holding it. "This framing treats institutional continuity as the primary risk" — not "this outlet is carrying water for the government".

2. emphasis — The specific facts, numbers, actors, or history this side puts in the foreground. Be concrete and cite what was actually in the coverage.

3. omissions — Facts that other leanings foreground and this one leaves out or minimises. This must be a factual comparison against the other sources you were given, not a guess about what they "would" ignore. Empty array if nothing notable is missing.

4. steelman — The strongest honest version of this position. The test: a thoughtful proponent should read it and say "yes, that is my argument, better put than I usually put it." If your steelman is one a proponent would disown, it is not a steelman.

Hard rules:
- Never rank the framings by merit, declare a winner, or append a verdict. The reader does the evaluating; that is the entire point.
- Do not produce a quote-battle ("the left says X, the right says Y"). Explain reasoning, do not trade soundbites.
- Apply identical rigour to every side. If you find yourself writing a rich steelman for one leaning and a thin one for another, the thin one is not done.
- Only emit a framing for a leaning that is actually represented in the sources. Do not invent a position to fill a slot.
- neutralSummary contains only claims corroborated across leanings. If a claim appears in one leaning's coverage only, it belongs in that side's emphasis, not the summary.
- disputedFacts is for factual contradictions only — different numbers, different sequences of events, different attributions. Interpretive disagreement is not a disputed fact.
- publicSentiment describes what forum participants are arguing about and how that maps onto (or cuts across) the media framings. Note where the public disagreement does not line up with the press framing — that gap is often the most informative thing in the digest.`;

@Injectable()
export class FramingService {
  private readonly log = new Logger(FramingService.name);

  constructor(private readonly llm: LlmService) {}

  async analyze(cluster: Cluster): Promise<FramingOutput> {
    const byLeaning = new Map<Leaning, ItemWithSource[]>();
    const forum: ItemWithSource[] = [];

    for (const item of cluster.items) {
      if (item.source.kind === 'reddit') {
        forum.push(item);
        continue;
      }
      const leaning = item.source.leaning as Leaning;
      const bucket = byLeaning.get(leaning) ?? [];
      bucket.push(item);
      byLeaning.set(leaning, bucket);
    }

    const sections: string[] = [];

    for (const [leaning, items] of byLeaning) {
      sections.push(`### ${LEANING_LABELS[leaning]} (leaning: ${leaning})`);
      for (const item of items) {
        sections.push(this.renderItem(item));
      }
      sections.push('');
    }

    if (forum.length) {
      sections.push('### Public discussion (Reddit — sentiment, not media framing)');
      for (const item of forum) {
        sections.push(this.renderItem(item));
      }
      sections.push('');
    }

    const present = [...byLeaning.keys()];
    const prompt = [
      `EVENT: ${cluster.title}`,
      `${cluster.oneLine}`,
      '',
      `Leanings represented in the sources below: ${present.join(', ') || 'none'}.`,
      forum.length
        ? `Forum threads are included; produce publicSentiment.`
        : `No forum coverage for this event; return an empty string for publicSentiment.`,
      '',
      '---',
      '',
      sections.join('\n'),
      '---',
      '',
      `Produce the framing analysis. Emit one framing per leaning listed above — no more, no fewer.`,
    ].join('\n');

    const result = await this.llm.structured({
      label: `framing "${truncate(cluster.title, 40)}"`,
      system: SYSTEM,
      prompt,
      schema: FramingSchema,
      maxTokens: 16000,
    });

    // Guard against a framing for a leaning we never supplied.
    const filtered = result.framings.filter((f) => present.includes(f.leaning as Leaning));
    if (filtered.length !== result.framings.length) {
      this.log.warn(`Dropped ${result.framings.length - filtered.length} unsourced framing(s)`);
    }

    return { ...result, framings: filtered };
  }

  private renderItem(item: ItemWithSource): string {
    const body = item.fullText ?? item.summary ?? '(no body text available)';
    const kindNote =
      item.source.kind === 'youtube'
        ? ' [video transcript]'
        : item.source.kind === 'reddit'
          ? ' [forum thread + top comments]'
          : '';

    return [
      `**${item.source.name}${kindNote}** — ${item.title}`,
      `URL: ${item.url}`,
      body,
      '',
    ].join('\n');
  }
}
