// Loaded here rather than relying on ConfigModule.forRoot(): this module's
// values are read at import time, which happens before Nest bootstraps.
import 'dotenv/config';

/**
 * Every knob in one place. Nothing here is required except ANTHROPIC_API_KEY —
 * the pipeline degrades to RSS-only if YouTube/Reddit credentials are absent.
 */

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export type LlmProvider = 'gemini' | 'anthropic';

export const config = {
  /** Which model provider the clustering and framing stages use. */
  llmProvider: (process.env.LLM_PROVIDER ?? 'gemini') as LlmProvider,

  gemini: {
    apiKey: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? '',
    // 3.6 Flash: GA, stronger than 3.5 Flash on complex agentic work at a
    // lower price and lower token usage. `gemini-flash-latest` tracks the
    // current flagship Flash if you'd rather not pin.
    model: process.env.GEMINI_MODEL ?? 'gemini-3.6-flash',
    /** minimal | low | medium | high — maps to Gemini's thinkingLevel. */
    thinkingLevel: process.env.GEMINI_THINKING_LEVEL ?? 'high',
  },

  /** Claude. Opus 5 — used when LLM_PROVIDER=anthropic. */
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY ?? '',
    model: process.env.CLAUDE_MODEL ?? 'claude-opus-5',
    /** low | medium | high | xhigh | max */
    effort: process.env.CLAUDE_EFFORT ?? 'high',
  },

  youtube: {
    apiKey: process.env.YOUTUBE_API_KEY ?? '',
    get enabled() {
      return Boolean(process.env.YOUTUBE_API_KEY);
    },
  },

  reddit: {
    clientId: process.env.REDDIT_CLIENT_ID ?? '',
    clientSecret: process.env.REDDIT_CLIENT_SECRET ?? '',
    userAgent: process.env.REDDIT_USER_AGENT ?? 'news-digest/0.1 (personal)',
    get enabled() {
      return Boolean(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET);
    },
  },

  pipeline: {
    /** Only consider items published within this window. */
    lookbackHours: num('LOOKBACK_HOURS', 30),
    /** Top N topics surfaced per digest. */
    topicCount: num('TOPIC_COUNT', 5),
    /** Per-feed cap before enrichment — keeps one chatty feed from dominating. */
    maxItemsPerFeed: num('MAX_ITEMS_PER_FEED', 25),
    /** How many articles get full-text extraction (the slow, network-heavy step). */
    maxArticleExtractions: num('MAX_ARTICLE_EXTRACTIONS', 60),
    /** Videos per channel to consider. */
    maxVideosPerChannel: num('MAX_VIDEOS_PER_CHANNEL', 4),
    /** Reddit posts per subreddit. */
    maxPostsPerSubreddit: num('MAX_POSTS_PER_SUBREDDIT', 12),
    /** Top comments pulled per reddit post. */
    maxCommentsPerPost: num('MAX_COMMENTS_PER_POST', 12),
    /** Character caps fed to the model per item — cost control, not a context limit. */
    articleCharLimit: num('ARTICLE_CHAR_LIMIT', 6000),
    transcriptCharLimit: num('TRANSCRIPT_CHAR_LIMIT', 9000),
    redditCharLimit: num('REDDIT_CHAR_LIMIT', 4000),
    /** Concurrency for outbound HTTP. Be a polite scraper. */
    fetchConcurrency: num('FETCH_CONCURRENCY', 5),
    requestTimeoutMs: num('REQUEST_TIMEOUT_MS', 20000),
  },

  /** Nightly cron, in server-local time. Default 23:30. */
  cron: process.env.DIGEST_CRON ?? '30 23 * * *',
  /** Set false to skip the schedule entirely (CLI-only usage). */
  cronEnabled: process.env.DIGEST_CRON_ENABLED !== 'false',

  port: num('PORT', 3000),
} as const;

/** Fail at startup with an actionable message rather than mid-pipeline. */
export function assertLlmKey(): void {
  if (config.llmProvider === 'gemini' && !config.gemini.apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not set. Copy .env.example to .env and add your key ' +
        '(https://aistudio.google.com/apikey).',
    );
  }
  if (config.llmProvider === 'anthropic' && !config.anthropic.apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set, but LLM_PROVIDER=anthropic. ' +
        'Add the key or set LLM_PROVIDER=gemini.',
    );
  }
}
