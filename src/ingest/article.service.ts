import { Injectable, Logger } from '@nestjs/common';
import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';
import { config } from '../common/config';
import { fetchWithTimeout, mapLimit, settle, truncate } from '../common/util';

/**
 * RSS gives you a headline and two sentences. Comparing how outlets *frame* a
 * story needs the body text, so we re-fetch and run Readability over it.
 *
 * This is the slowest stage and the one most likely to partially fail
 * (paywalls, JS-rendered pages, bot walls). Failure is fine — the item keeps
 * its RSS snippet and still participates in clustering, just with less signal.
 */
@Injectable()
export class ArticleService {
  private readonly log = new Logger(ArticleService.name);

  async extractMany(
    targets: { id: string; url: string }[],
  ): Promise<Map<string, string>> {
    const capped = targets.slice(0, config.pipeline.maxArticleExtractions);
    const out = new Map<string, string>();

    const results = await mapLimit(capped, config.pipeline.fetchConcurrency, (t) =>
      settle(`extract ${t.url}`, () => this.extract(t.url), this.log),
    );

    results.forEach((text, i) => {
      if (text) out.set(capped[i].id, text);
    });

    this.log.log(`Article text: ${out.size}/${capped.length} extracted`);
    return out;
  }

  async extract(url: string): Promise<string | null> {
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('html')) throw new Error(`non-HTML (${contentType})`);

    const html = await res.text();

    // jsdom is noisy about CSS it can't parse on news sites; silence it.
    const virtualConsole = new VirtualConsole();
    const dom = new JSDOM(html, { url, virtualConsole });

    try {
      const article = new Readability(dom.window.document).parse();
      const text = article?.textContent?.trim();
      if (!text || text.length < 400) return null;
      return truncate(text, config.pipeline.articleCharLimit);
    } finally {
      dom.window.close();
    }
  }
}
