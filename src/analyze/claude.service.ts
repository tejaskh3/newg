import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z, ZodType } from 'zod';
import { config } from '../common/config';
import { LlmService, type StructuredRequest } from './llm.types';

/**
 * Claude via the Anthropic SDK. Kept as an alternative provider — set
 * LLM_PROVIDER=anthropic to use it.
 *
 * Everything goes through `messages.parse`, so a malformed response is a
 * schema error rather than a JSON.parse surprise at 11:40pm.
 */
@Injectable()
export class ClaudeService extends LlmService {
  readonly providerName = 'anthropic';
  readonly modelName = config.anthropic.model;

  private readonly log = new Logger(ClaudeService.name);
  private client: Anthropic | null = null;

  private get anthropic(): Anthropic {
    if (!this.client) {
      if (!config.anthropic.apiKey) {
        throw new Error(
          'ANTHROPIC_API_KEY is not set. Add it to .env, or set LLM_PROVIDER=gemini.',
        );
      }
      this.client = new Anthropic({ apiKey: config.anthropic.apiKey });
    }
    return this.client;
  }

  /**
   * Adaptive thinking is on by default on Opus 5 — this is judgement work
   * (what matters today, what is a side omitting), so we leave it on and give
   * max_tokens room for it.
   */
  async structured<S extends ZodType>(req: StructuredRequest<S>): Promise<z.infer<S>> {
    const started = Date.now();

    const message = await this.anthropic.messages.parse({
      model: config.anthropic.model,
      max_tokens: req.maxTokens ?? 16000,
      output_config: {
        effort: config.anthropic.effort as 'low' | 'medium' | 'high' | 'xhigh' | 'max',
        format: zodOutputFormat(req.schema),
      },
      system: req.system,
      messages: [{ role: 'user', content: req.prompt }],
    });

    // Safety classifiers return HTTP 200 with an empty/partial body — check
    // stop_reason before touching parsed_output.
    if (message.stop_reason === 'refusal') {
      throw new Error(
        `${req.label}: request was declined (${message.stop_details?.category ?? 'unspecified'})`,
      );
    }
    if (message.stop_reason === 'max_tokens') {
      throw new Error(`${req.label}: hit max_tokens — raise the cap or trim the input`);
    }
    if (!message.parsed_output) {
      throw new Error(`${req.label}: model returned no parseable output`);
    }

    const usage = message.usage;
    this.log.log(
      `${req.label}: ${Date.now() - started}ms · in ${usage.input_tokens} ` +
        `(cache read ${usage.cache_read_input_tokens ?? 0}) · out ${usage.output_tokens}`,
    );

    return message.parsed_output;
  }
}
