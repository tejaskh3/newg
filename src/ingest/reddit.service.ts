import { Injectable, Logger } from '@nestjs/common';
import type { Source } from '@prisma/client';
import { config } from '../common/config';
import { fetchWithTimeout, hoursAgo, mapLimit, settle, truncate } from '../common/util';
import type { RawItem } from './rss.service';

interface RedditListing<T> {
  data?: { children?: { kind?: string; data?: T }[] };
}

interface RedditPost {
  id: string;
  title: string;
  permalink: string;
  url?: string;
  author?: string;
  created_utc: number;
  score?: number;
  num_comments?: number;
  selftext?: string;
  stickied?: boolean;
  over_18?: boolean;
}

interface RedditComment {
  body?: string;
  score?: number;
  author?: string;
  stickied?: boolean;
}

/**
 * Reddit is the third axis: not how media frames an event, but what people
 * are actually arguing about underneath it. The comment bodies matter more
 * than the post titles — that's where the sentiment lives.
 *
 * App-only OAuth (client_credentials). No user account needed; read-only.
 */
@Injectable()
export class RedditService {
  private readonly log = new Logger(RedditService.name);
  private token: { value: string; expiresAt: number } | null = null;

  async fetchAll(sources: Source[]): Promise<RawItem[]> {
    if (!config.reddit.enabled) {
      this.log.warn('Reddit credentials not set — skipping Reddit ingestion');
      return [];
    }

    const usable = sources.filter((s) => s.subreddit);
    const cutoff = hoursAgo(config.pipeline.lookbackHours);

    const perSub = await mapLimit(usable, 2, (source) =>
      settle(`Reddit r/${source.subreddit}`, () => this.fetchSub(source, cutoff), this.log),
    );

    const items = perSub.flatMap((r) => r ?? []);
    this.log.log(`Reddit: ${items.length} threads`);
    return items;
  }

  private async authToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) {
      return this.token.value;
    }

    const basic = Buffer.from(
      `${config.reddit.clientId}:${config.reddit.clientSecret}`,
    ).toString('base64');

    const res = await fetchWithTimeout('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        authorization: `Basic ${basic}`,
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': config.reddit.userAgent,
      },
      body: 'grant_type=client_credentials',
    });

    if (!res.ok) {
      throw new Error(`reddit auth HTTP ${res.status}: ${truncate(await res.text(), 200)}`);
    }

    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = {
      value: body.access_token,
      expiresAt: Date.now() + body.expires_in * 1000,
    };
    return this.token.value;
  }

  private async api<T>(path: string): Promise<T> {
    const token = await this.authToken();
    const res = await fetchWithTimeout(`https://oauth.reddit.com${path}`, {
      headers: {
        authorization: `Bearer ${token}`,
        'user-agent': config.reddit.userAgent,
      },
    });
    if (!res.ok) throw new Error(`reddit HTTP ${res.status} on ${path}`);
    return (await res.json()) as T;
  }

  private async fetchSub(source: Source, cutoff: Date): Promise<RawItem[]> {
    const listing = await this.api<RedditListing<RedditPost>>(
      `/r/${source.subreddit}/hot?limit=${config.pipeline.maxPostsPerSubreddit}&raw_json=1`,
    );

    const posts = (listing.data?.children ?? [])
      .map((c) => c.data)
      .filter((p): p is RedditPost => Boolean(p?.id && p?.title))
      .filter((p) => !p.stickied && !p.over_18)
      .filter((p) => new Date(p.created_utc * 1000) >= cutoff);

    return mapLimit(posts, 2, async (post) => {
      const comments = await settle(
        `comments ${post.id}`,
        () => this.topComments(source.subreddit!, post.id),
        this.log,
      );

      // The item body is the post text plus the highest-voted comments —
      // that composite is what represents "the discussion" downstream.
      const body = [
        post.selftext?.trim() ? `POST: ${post.selftext.trim()}` : '',
        comments?.length ? `TOP COMMENTS:\n${comments.join('\n---\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      return {
        sourceId: source.id,
        externalId: post.id,
        url: `https://www.reddit.com${post.permalink}`,
        title: post.title,
        author: post.author ? `u/${post.author}` : undefined,
        publishedAt: new Date(post.created_utc * 1000),
        summary: `${post.score ?? 0} points · ${post.num_comments ?? 0} comments`,
        fullText: body ? truncate(body, config.pipeline.redditCharLimit) : undefined,
        score: post.score ?? 0,
      };
    });
  }

  private async topComments(subreddit: string, postId: string): Promise<string[]> {
    const limit = config.pipeline.maxCommentsPerPost;
    const res = await this.api<RedditListing<RedditComment>[]>(
      `/r/${subreddit}/comments/${postId}?limit=${limit}&sort=top&depth=1&raw_json=1`,
    );

    // Response is [postListing, commentListing]; we only want the second.
    const commentListing = res[1];
    return (commentListing?.data?.children ?? [])
      .map((c) => c.data)
      .filter((c): c is RedditComment => Boolean(c?.body))
      .filter((c) => !c.stickied && c.body !== '[deleted]' && c.body !== '[removed]')
      .slice(0, limit)
      .map((c) => `[${c.score ?? 0}] ${truncate(c.body, 400)}`);
  }
}
