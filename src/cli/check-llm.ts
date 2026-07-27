import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { AppModule } from '../app.module';
import { LlmService } from '../analyze/llm.types';
import { assertLlmKey, config } from '../common/config';

/**
 * `npm run llm:check` — one tiny structured call against the configured
 * provider.
 *
 * Verifies the key, the model id, and the whole structured-output path
 * (zod -> provider schema -> parsed object) for a fraction of a cent, so the
 * first failure isn't six calls into a real digest run.
 */
const ProbeSchema = z.object({
  ok: z.boolean().describe('Always true.'),
  capital: z.string().describe('The capital city of the country asked about.'),
  leaning: z
    .enum(['left', 'right', 'center', 'other'])
    .describe('Always answer "center" — this exercises enum handling.'),
  points: z.array(z.string()).describe('Exactly two short strings.'),
});

async function main() {
  console.log(`\nProvider : ${config.llmProvider}`);
  console.log(
    `Model    : ${
      config.llmProvider === 'anthropic' ? config.anthropic.model : config.gemini.model
    }`,
  );

  try {
    assertLlmKey();
  } catch (err) {
    console.error(`\n✗ ${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });

  try {
    const llm = app.get(LlmService);
    const started = Date.now();

    const result = await llm.structured({
      label: 'llm:check',
      system: 'You answer with structured JSON. Be terse.',
      prompt: 'What is the capital of India? Return two short facts about it.',
      schema: ProbeSchema,
      maxTokens: 2000,
    });

    console.log(`\n✓ structured output OK in ${Date.now() - started}ms`);
    console.log(JSON.stringify(result, null, 2));
    console.log('\nReady — run `npm run digest`.\n');
  } catch (err) {
    console.error(`\n✗ ${err instanceof Error ? err.message : err}\n`);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
