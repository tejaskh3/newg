import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI, FinishReason, ThinkingLevel } from '@google/genai';
import { z, type ZodType } from 'zod';
import { config } from '../common/config';
import { LlmService, type StructuredRequest } from './llm.types';

/**
 * Gemini via the official @google/genai SDK.
 *
 * Uses `responseJsonSchema` rather than `responseSchema`: the former takes
 * standard JSON Schema (which zod emits directly), the latter takes Google's
 * OpenAPI 3.0 subset and needs a hand-written translation layer.
 */
@Injectable()
export class GeminiService extends LlmService {
  readonly providerName = 'gemini';
  readonly modelName = config.gemini.model;

  private readonly log = new Logger(GeminiService.name);
  private client: GoogleGenAI | null = null;

  private get genai(): GoogleGenAI {
    if (!this.client) {
      if (!config.gemini.apiKey) {
        throw new Error(
          'GEMINI_API_KEY is not set. Copy .env.example to .env and add your key ' +
            '(get one at https://aistudio.google.com/apikey).',
        );
      }
      this.client = new GoogleGenAI({ apiKey: config.gemini.apiKey });
    }
    return this.client;
  }

  async structured<S extends ZodType>(req: StructuredRequest<S>): Promise<z.infer<S>> {
    const started = Date.now();

    const response = await this.genai.models.generateContent({
      model: config.gemini.model,
      contents: req.prompt,
      config: {
        systemInstruction: req.system,
        responseMimeType: 'application/json',
        responseJsonSchema: toGeminiJsonSchema(req.schema),
        maxOutputTokens: req.maxTokens ?? 16000,
        thinkingConfig: { thinkingLevel: thinkingLevelFor(config.gemini.thinkingLevel) },
      },
    });

    const candidate = response.candidates?.[0];
    const finish = candidate?.finishReason;

    // Gemini returns 200 with a truncated or empty body in these cases rather
    // than throwing, so they have to be checked explicitly.
    if (finish === FinishReason.MAX_TOKENS) {
      throw new Error(
        `${req.label}: hit maxOutputTokens — raise the cap or trim the input. ` +
          `Note thinking tokens count toward this budget on Gemini.`,
      );
    }
    if (finish === FinishReason.SAFETY || finish === FinishReason.PROHIBITED_CONTENT) {
      throw new Error(`${req.label}: blocked by safety filters (${finish})`);
    }
    if (response.promptFeedback?.blockReason) {
      throw new Error(
        `${req.label}: prompt blocked (${response.promptFeedback.blockReason})`,
      );
    }

    const text = response.text;
    if (!text) {
      throw new Error(`${req.label}: model returned no text (finishReason=${finish})`);
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error(
        `${req.label}: response was not valid JSON despite responseMimeType. ` +
          `First 200 chars: ${text.slice(0, 200)}`,
      );
    }

    // Schema-conformance is enforced client-side. Gemini honours the schema
    // well but does not guarantee it the way a strict tool call would, and a
    // silently-missing field would surface much later as an empty digest.
    const parsed = req.schema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(
        `${req.label}: response did not match schema — ${z.prettifyError(parsed.error)}`,
      );
    }

    const usage = response.usageMetadata;
    this.log.log(
      `${req.label}: ${Date.now() - started}ms · in ${usage?.promptTokenCount ?? '?'} · ` +
        `thoughts ${usage?.thoughtsTokenCount ?? 0} · out ${usage?.candidatesTokenCount ?? '?'}`,
    );

    return parsed.data;
  }
}

function thinkingLevelFor(level: string): ThinkingLevel {
  switch (level.toLowerCase()) {
    case 'minimal':
      return ThinkingLevel.MINIMAL;
    case 'low':
      return ThinkingLevel.LOW;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    default:
      return ThinkingLevel.HIGH;
  }
}

/**
 * zod -> JSON Schema, minus the bits Gemini rejects.
 *
 * `responseJsonSchema` supports a documented subset: $defs/$ref, type, format,
 * title, description, enum, items, prefixItems, min/maxItems, minimum, maximum,
 * anyOf, oneOf, properties, additionalProperties, required. Anything else
 * (notably `$schema`) can cause a 400, so it is stripped.
 */
export function toGeminiJsonSchema(schema: ZodType): unknown {
  const json = z.toJSONSchema(schema, { target: 'draft-7', io: 'output' });
  return stripUnsupported(json);
}

const SUPPORTED_KEYS = new Set([
  '$defs',
  '$ref',
  '$id',
  '$anchor',
  'type',
  'format',
  'title',
  'description',
  'enum',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'anyOf',
  'oneOf',
  'properties',
  'additionalProperties',
  'required',
  'propertyOrdering',
]);

function stripUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (node === null || typeof node !== 'object') return node;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (!SUPPORTED_KEYS.has(key)) continue;
    // Under `properties`, keys are user-defined field names — don't filter those.
    out[key] =
      key === 'properties' || key === '$defs'
        ? Object.fromEntries(
            Object.entries((value ?? {}) as Record<string, unknown>).map(([k, v]) => [
              k,
              stripUnsupported(v),
            ]),
          )
        : stripUnsupported(value);
  }
  return out;
}
