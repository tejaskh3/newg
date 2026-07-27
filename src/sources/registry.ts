/**
 * Static outlet -> leaning map.
 *
 * Deliberately hand-maintained rather than LLM-inferred. Asking a model to
 * judge an outlet's bias from a single article is subjective and unstable
 * across runs; tagging by source is how AllSides / Ad Fontes do it and it
 * makes the framing comparison reproducible.
 *
 * `leaning` here means "editorial stance in Indian political coverage", not
 * a US-style left/right axis:
 *   left   — critical of the incumbent government, social-justice framing
 *   right  — aligned with the incumbent government / Hindutva-adjacent
 *   center — legacy broadsheets that mostly play it straight
 *   other  — regional, business-first, or international desks whose axis is
 *            something else entirely (markets, foreign policy, state politics)
 *
 * Adjust these as you read. Being wrong here is visible and fixable; being
 * vague is not.
 */

export type Leaning = 'left' | 'right' | 'center' | 'other';
export type SourceKind = 'news' | 'youtube' | 'reddit';

export interface SourceSeed {
  slug: string;
  name: string;
  kind: SourceKind;
  leaning: Leaning;
  feedUrl?: string;
  channelId?: string;
  subreddit?: string;
  active?: boolean;
}

/**
 * Every URL below was verified to return parseable XML with items. Indian
 * news feeds rot constantly — outlets migrate to Next.js and quietly start
 * serving HTML from the old /feed path, or empty <rss> shells. Run
 * `npm run sources:check` before blaming the pipeline for thin coverage.
 *
 * Already learned the hard way (do not re-add without re-verifying):
 *   thewire.in/rss, /feed, /rss.xml  → HTML shell, no feed left
 *   thequint.com/stories.rss         → valid XML, permanently zero items
 *   swarajyamag.com/feed             → same, zero items
 *   business-standard.com/rss/*      → 403 to every user-agent
 *   theprint.in/feed/                → HTML homepage (use the category feed)
 *   firstpost.com/rss/india.xml      → HTML (use the commonfeeds path)
 *
 * Google News per-outlet RSS looks like a tidy fallback for these and is a
 * trap: the <link> is an opaque news.google.com token that no longer
 * redirects to the publisher, so you get neither extractable text nor a
 * citable URL.
 */
export const NEWS_SOURCES: SourceSeed[] = [
  // --- center / legacy broadsheet ---
  {
    slug: 'the-hindu',
    name: 'The Hindu',
    kind: 'news',
    leaning: 'center',
    feedUrl: 'https://www.thehindu.com/news/national/feeder/default.rss',
  },
  {
    slug: 'indian-express',
    name: 'The Indian Express',
    kind: 'news',
    leaning: 'center',
    feedUrl: 'https://indianexpress.com/section/india/feed/',
  },
  {
    slug: 'hindustan-times',
    name: 'Hindustan Times',
    kind: 'news',
    leaning: 'center',
    feedUrl: 'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml',
  },
  {
    slug: 'ndtv',
    name: 'NDTV',
    kind: 'news',
    leaning: 'center',
    feedUrl: 'https://feeds.feedburner.com/ndtvnews-india-news',
  },
  {
    slug: 'toi',
    name: 'Times of India',
    kind: 'news',
    leaning: 'center',
    feedUrl: 'https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms',
  },

  // --- left / government-critical ---
  {
    slug: 'scroll',
    name: 'Scroll.in',
    kind: 'news',
    leaning: 'left',
    feedUrl: 'https://feeds.feedburner.com/ScrollinArticles.rss',
  },
  {
    // The Hindu's current-affairs magazine. Distinctly left of the daily —
    // tagged separately on purpose so it isn't averaged into 'center'.
    slug: 'frontline',
    name: 'Frontline',
    kind: 'news',
    leaning: 'left',
    feedUrl: 'https://frontline.thehindu.com/feeder/default.rss',
  },
  {
    slug: 'sabrang',
    name: 'SabrangIndia',
    kind: 'news',
    leaning: 'left',
    feedUrl: 'https://sabrangindia.in/feed/',
  },
  {
    slug: 'newsminute',
    name: 'The News Minute',
    kind: 'news',
    leaning: 'left',
    feedUrl: 'https://www.thenewsminute.com/stories.rss',
  },
  {
    slug: 'newslaundry',
    name: 'Newslaundry',
    kind: 'news',
    leaning: 'left',
    feedUrl: 'https://www.newslaundry.com/stories.rss',
  },

  // --- right / government-aligned ---
  {
    slug: 'opindia',
    name: 'OpIndia',
    kind: 'news',
    leaning: 'right',
    feedUrl: 'https://www.opindia.com/feed/',
  },
  {
    slug: 'organiser',
    name: 'Organiser',
    kind: 'news',
    leaning: 'right',
    feedUrl: 'https://organiser.org/feed/',
  },
  {
    slug: 'firstpost',
    name: 'Firstpost',
    kind: 'news',
    leaning: 'right',
    feedUrl: 'https://www.firstpost.com/commonfeeds/v1/mfp/rss/india.xml',
  },
  {
    slug: 'india-tv',
    name: 'India TV',
    kind: 'news',
    leaning: 'right',
    feedUrl: 'https://www.indiatvnews.com/rssnews/topstory-india.xml',
  },

  // --- other axis: business, foreign policy, wire services ---
  {
    slug: 'the-print',
    name: 'ThePrint',
    kind: 'news',
    leaning: 'other',
    feedUrl: 'https://theprint.in/category/politics/feed/',
  },
  {
    slug: 'mint',
    name: 'Mint',
    kind: 'news',
    leaning: 'other',
    feedUrl: 'https://www.livemint.com/rss/politics',
  },
  {
    slug: 'economic-times',
    name: 'The Economic Times',
    kind: 'news',
    leaning: 'other',
    feedUrl:
      'https://economictimes.indiatimes.com/news/politics-and-nation/rssfeeds/1052732854.cms',
  },
];

/**
 * Curated channel list per leaning. Auto-classifying arbitrary channels that
 * happen to rank for a query is how you end up summarising a rage-bait short
 * as if it were reporting — so the list stays hand-picked.
 *
 * channelId is the UC... id, not the @handle. Get it from a channel's page
 * source, or: https://www.googleapis.com/youtube/v3/channels?forHandle=@ravishkumar&part=id&key=KEY
 * Left blank below where you should verify before trusting; the seeder skips
 * entries with an empty channelId.
 */
export const YOUTUBE_SOURCES: SourceSeed[] = [
  {
    slug: 'yt-ravish-kumar',
    name: 'Ravish Kumar Official',
    kind: 'youtube',
    leaning: 'left',
    channelId: 'UCUdOoVWuWmgo1wByzcsyKDQ',
  },
  {
    slug: 'yt-the-deshbhakt',
    name: 'The Deshbhakt',
    kind: 'youtube',
    leaning: 'left',
    channelId: 'UCJesHlnBSMheYrOtiRrqA7g',
  },
  {
    slug: 'yt-the-print',
    name: 'ThePrint',
    kind: 'youtube',
    leaning: 'other',
    channelId: 'UCuyRsHZILrU7ZDIAbGASHdA',
  },
  {
    slug: 'yt-thelallantop',
    name: 'The Lallantop',
    kind: 'youtube',
    leaning: 'center',
    channelId: 'UCx8Z14PpntdaxCt2hakbQLQ',
  },
  {
    slug: 'yt-abp-news',
    name: 'ABP News',
    kind: 'youtube',
    leaning: 'right',
    channelId: 'UCRWFSbif-RFENbBrSiez1DA',
  },
  {
    slug: 'yt-republic-world',
    name: 'Republic World',
    kind: 'youtube',
    leaning: 'right',
    channelId: 'UCwqusr8YDwM-3mEYTDeJHzw',
  },
];

export const REDDIT_SOURCES: SourceSeed[] = [
  // Reddit is a third axis, not a fourth outlet. `leaning` on these rows is
  // a rough prior about the sub's median politics; the digest treats reddit
  // content as public sentiment, not as media framing.
  { slug: 'r-india', name: 'r/india', kind: 'reddit', leaning: 'other', subreddit: 'india' },
  {
    slug: 'r-indiaspeaks',
    name: 'r/IndiaSpeaks',
    kind: 'reddit',
    leaning: 'right',
    subreddit: 'IndiaSpeaks',
  },
  {
    slug: 'r-librandu',
    name: 'r/librandu',
    kind: 'reddit',
    leaning: 'left',
    subreddit: 'librandu',
  },
  {
    slug: 'r-indianews',
    name: 'r/IndiaNews',
    kind: 'reddit',
    leaning: 'other',
    subreddit: 'IndiaNews',
  },
];

export const ALL_SOURCES: SourceSeed[] = [
  ...NEWS_SOURCES,
  ...YOUTUBE_SOURCES,
  ...REDDIT_SOURCES,
];

export const LEANING_LABELS: Record<Leaning, string> = {
  left: 'Left / government-critical',
  right: 'Right / government-aligned',
  center: 'Centre / legacy press',
  other: 'Other axis (business, foreign policy, regional)',
};
