import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DigestService } from '../digest/digest.service';
import { renderTerminal } from '../digest/render';

/** `npm run digest:show [YYYY-MM-DD]` — reprint without re-running the pipeline. */
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });

  try {
    const digests = app.get(DigestService);
    const date = process.argv[2];
    const digest = date ? await digests.byDate(date) : await digests.latest();
    console.log(renderTerminal(digest));
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
