# Personal news digest

A nightly briefing on Indian politics that shows you **how each side is reasoning**, side by side, instead of handing you one pre-digested "neutral" take.

Audience of one. No auth, no payments, no multi-user anything until it earns a place in the morning routine.

---

## Quick start

```bash
npm install
cp .env.example .env          # add GEMINI_API_KEY
npm run db:push               # create the SQLite database
npm run db:seed               # load the source registry

npm run sources:check         # verify every feed is alive (no API cost)
npm run llm:check             # one tiny model call — verifies key, model, schema path
npm run ingest                # fetch + extract only, no model calls (no API cost)
npm run digest                # the real thing: ingest -> cluster -> frame
```

`npm run digest` prints to the terminal and writes `out/YYYY-MM-DD.md`.

Only `GEMINI_API_KEY` is required ([get one here](https://aistudio.google.com/apikey)). Without YouTube/Reddit credentials those stages skip themselves and you get a news-only digest.

### Model provider

Defaults to **Gemini** (`gemini-3.6-flash`). Claude is kept as an alternative — everything downstream injects a provider-agnostic `LlmService`, so switching is a config change:

```bash
LLM_PROVIDER=gemini      # default; needs GEMINI_API_KEY
LLM_PROVIDER=anthropic   # needs ANTHROPIC_API_KEY
```

Model choice matters most for the framing stage — that's where the product lives. `gemini-3.6-flash` is GA and stronger than 3.5 Flash on complex agentic work at a lower price; `gemini-3.5-flash-lite` is cheaper but the steelmen get noticeably thinner. `GEMINI_THINKING_LEVEL` (`minimal`/`low`/`medium`/`high`) is the other lever.

Note that `GEMINI_API_KEY` and `YOUTUBE_API_KEY` are different Google products and different keys.

---

## What it does

```
RSS (17 outlets, 4 leanings)  ─┐
YouTube + transcripts          ├─→ cluster into events ─→ per-leaning framing ─→ Postgres/SQLite ─→ API + markdown
Reddit threads + top comments ─┘        (1 model call)       (1 call per topic)
```

1. **Ingest** — pull every feed, re-fetch each article and run Readability over it (RSS snippets are too thin to compare framing). Pull recent videos from curated channels with their caption tracks. Pull hot threads plus top comments from four subreddits.
2. **Cluster** — one model call groups everything into distinct *events* and ranks the top 5 by what actually changes how you're governed.
3. **Frame** — one call per topic produces the shared factual core, the points where sources contradict each other on fact, and a per-leaning breakdown.
4. **Serve** — versioned JSON at `/v1/digests/latest`, plus terminal and markdown renderers.

---

## Why per-leaning framing, and why it's built this way

The goal isn't a neutral summary. A single AI-written "here's what happened" flattens the actual disagreement and outsources the thinking — which is the thing worth keeping.

But surfacing opposing views is **not automatically good**. Bail et al. (2018) found that passive or adversarial exposure to the other side can *increase* polarisation. The effect depends heavily on presentation. So that finding is designed around rather than ignored:

| Design choice | Why |
|---|---|
| Every framing has a **`reasoning`** field — the premise that makes this reading coherent | "Here's how they reason" tends to open people up; "here's what they said" tends to entrench |
| Every framing has a **`steelman`** — passing only if a proponent would endorse it | Blocks the strawman failure mode that drives the backfire effect |
| The prompt **forbids ranking framings or appending a verdict** | The reader does the evaluating; that's the whole exercise |
| Identical structure and space per leaning; ordered left → centre → right | No side renders as the default with the others as deviations |
| The neutral summary is present but **short, and sits alongside the framings** | You need shared facts to evaluate framings, but it isn't the headline output |
| **`omissions`** is a factual diff against the other sources in the same cluster | Not a guess about what a side "would" ignore |
| Reddit is a separate `publicSentiment` axis, not a fifth outlet | Public argument often cuts across press framing — that gap is usually the most informative thing in the digest |

Bias is tagged **by outlet**, from a static registry (`src/sources/registry.ts`), never inferred by the model from article content. Inferred bias is subjective and unstable run to run; source tagging is reproducible and, when wrong, visibly and cheaply fixable.

---

## Commands

| Command | Cost | What |
|---|---|---|
| `npm run sources:check` | free | Fetch every feed, report item counts and staleness per leaning |
| `npm run llm:check` | ~1 tiny call | One structured call: verifies key, model id and the zod->schema path |
| `npm run ingest` | free | Ingest + extract only; prints the leaning balance the framing stage would see |
| `npm run digest` | ~6 model calls | Full pipeline, prints and writes `out/<date>.md` |
| `npm run digest:show [date]` | free | Reprint a stored digest |
| `npm start` / `npm run start:dev` | free | API server |
| `npm run db:studio` | free | Browse the data |

## API

```
GET  /v1/digests/latest      most recent completed digest (what a client should poll)
GET  /v1/digests/latest.md   same, pre-rendered markdown
GET  /v1/digests/today       today only — 404 until tonight's run
GET  /v1/digests             list of dates
GET  /v1/digests/:date       one date
POST /v1/digests/run         trigger a run now
```

Flat JSON, no HTML, no frontend assumptions — a mobile client later needs no API changes.

---

## Feed rot is the main maintenance burden

Indian outlets migrate platforms constantly and don't redirect their old feed paths. They serve an HTML shell, or a valid but permanently empty `<rss>` document. Both look identical to "quiet news day".

Four outlets were dropped during the initial build because their feeds are dead: **The Wire** (HTML shell at every known path), **The Quint** and **Swarajya** (valid XML, zero items), **Business Standard** (403 to every user-agent). Details are in the comment block in `src/sources/registry.ts` — read it before re-adding any of them.

Google News per-outlet RSS looks like the obvious fallback and is a trap: its `<link>` is an opaque `news.google.com` token that no longer redirects to the publisher, so you get neither extractable text nor a citable URL.

**Run `npm run sources:check` whenever a leaning looks thin.** If one leaning drops to one or two live feeds, the framing comparison is lopsided regardless of prompt quality.

### YouTube channel IDs

`registry.ts` needs `UC...` channel IDs, not `@handles`. To resolve one:

```bash
curl "https://www.googleapis.com/youtube/v3/channels?forHandle=@thelallantop&part=id&key=$YOUTUBE_API_KEY"
```

Entries with a blank `channelId` are skipped by the seeder. The shipped IDs are best-effort — verify them before trusting that a channel's absence means it published nothing.

---

## Cost and tuning

Roughly `1 + topicCount` model calls per run (default 6). The levers, all in `.env`:

- `GEMINI_THINKING_LEVEL` — `minimal` … `high` (or `CLAUDE_EFFORT` on Anthropic). Framing quality is the product; start at `high` and only lower it after comparing output you're happy with.
- `MAX_ARTICLE_EXTRACTIONS` (60) — the main ingestion time/cost lever.
- `ARTICLE_CHAR_LIMIT` / `TRANSCRIPT_CHAR_LIMIT` — per-item caps sent to the model.
- `TOPIC_COUNT` (5), `LOOKBACK_HOURS` (30).

Re-running `npm run digest` on the same date **replaces** that date's topics, so it's safe to hammer while iterating on prompts.

---

## Moving to Postgres

Local dev is SQLite so the whole thing runs with zero external services. Nothing in the schema uses a SQLite-only feature. To switch:

1. `provider = "postgresql"` in `prisma/schema.prisma`
2. Point `DATABASE_URL` at Railway
3. `npm run db:push && npm run db:seed`

The one thing to revisit: `disputedFacts`, `emphasis` and `omissions` are JSON-encoded strings (SQLite has no array type). On Postgres they can become `String[]` — the DTO layer already normalises both directions.

## Scheduling

The nightly cron (`DIGEST_CRON`, default `30 23 * * *`) runs in-process when the API server is up. Set `DIGEST_CRON_ENABLED=false` for CLI-only use — `.env.example` ships with it disabled so a stray `npm start` doesn't surprise you with an API bill.

---

## Status

Verified working: ingestion (17/17 feeds), Readability extraction, clustering/framing prompts and schemas, persistence, API routes, both renderers.

**Not yet exercised against the live API** — no `GEMINI_API_KEY` was available at build time, so the two model stages have never actually run. The zod -> Gemini JSON Schema conversion *was* verified offline (`$schema` stripped, enums/required/descriptions preserved), and both entry points fail fast with an actionable message when the key is missing.

Run `npm run llm:check` first: it exercises the whole structured-output path in one cheap call, so a bad key or model id surfaces immediately rather than six calls into a digest.
