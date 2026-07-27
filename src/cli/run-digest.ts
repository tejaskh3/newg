import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from '../app.module';
import { PipelineService } from '../pipeline/pipeline.service';
import { DigestService } from '../digest/digest.service';
import { renderTerminal, renderMarkdown } from '../digest/render';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `npm run digest` — the whole thing, once, now.
 *
 * This is the consumption path that matters for v1: if reading this output
 * over coffee doesn't beat scrolling Twitter, nothing downstream (PWA, audio,
 * mobile) is going to fix that.
 */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });
  const log = new Logger('digest');

  try {
    const pipeline = app.get(PipelineService);
    const digests = app.get(DigestService);

    const result = await pipeline.run();

    if (result.status === 'failed') {
      log.error(`Failed: ${result.error}`);
      process.exitCode = 1;
      return;
    }

    const digest = await digests.byDate(result.date);

    console.log(renderTerminal(digest));

    mkdirSync('out', { recursive: true });
    const path = join('out', `${digest.date}.md`);
    writeFileSync(path, renderMarkdown(digest), 'utf8');
    console.log(`\nWritten to ${path}\n`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
