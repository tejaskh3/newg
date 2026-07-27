import { z } from 'zod';

/**
 * Structured-output schemas for the two Claude calls in the pipeline.
 *
 * Keep these tight. Anthropic's structured outputs don't support numeric or
 * string length constraints, so bounds live in the prompt and are enforced
 * loosely here (arrays, enums, required fields).
 */

export const LEANINGS = ['left', 'right', 'center', 'other'] as const;

/** Stage 1: cluster the day's items into the events worth knowing about. */
export const ClusterSchema = z.object({
  topics: z.array(
    z.object({
      title: z
        .string()
        .describe('Neutral, specific headline for the event. No editorial adjectives.'),
      oneLine: z
        .string()
        .describe('One sentence a reader could skim to decide whether to read on.'),
      // Bounded explicitly: a bare .int() makes zod emit the ±2^53 safe-integer
      // range into the JSON schema, which is noise in the model's context.
      rank: z
        .number()
        .int()
        .min(1)
        .max(20)
        .describe('1 = most important for an informed citizen today.'),
      whyItMatters: z
        .string()
        .describe(
          'Two sentences on the concrete stake: who is affected, what changes, what to watch next. Not "this is significant".',
        ),
      itemRefs: z
        .array(z.string())
        .describe('The ref ids (e.g. "n12", "y3", "r7") of every item covering this event.'),
    }),
  ),
});

export type ClusterOutput = z.infer<typeof ClusterSchema>;

/** Stage 2: how each side is covering one clustered event. */
export const FramingSchema = z.object({
  neutralSummary: z
    .string()
    .describe(
      'The factual core every source agrees on, 3-5 sentences. Only claims corroborated across leanings. This sits alongside the framings, it does not replace them.',
    ),
  disputedFacts: z
    .array(z.string())
    .describe(
      'Specific factual claims (numbers, sequences, attributions) where sources contradict each other. Empty array if coverage is factually consistent. Do NOT put interpretive disagreements here.',
    ),
  framings: z.array(
    z.object({
      leaning: z.enum(LEANINGS),
      reasoning: z
        .string()
        .describe(
          'The underlying logic: what premise or value makes this reading coherent to someone who holds it? Explain the reasoning, do not characterise the people.',
        ),
      emphasis: z
        .array(z.string())
        .describe('Specific facts or angles this side foregrounds.'),
      omissions: z
        .array(z.string())
        .describe(
          'Facts other sides foreground that this side leaves out or downplays. Empty array if none.',
        ),
      steelman: z
        .string()
        .describe(
          'The strongest, most reasonable version of this position, stated so a proponent would say "yes, that is my argument".',
        ),
    }),
  ),
  publicSentiment: z
    .string()
    .describe(
      'What people in the discussion threads are actually arguing about, and where the disagreement sits relative to the media framings. Empty string if there was no forum coverage.',
    ),
});

export type FramingOutput = z.infer<typeof FramingSchema>;
