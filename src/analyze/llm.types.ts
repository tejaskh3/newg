import type { ZodType, z } from 'zod';

/**
 * The pipeline only ever asks one thing of a model: "read this, return an
 * object matching this schema". Keeping that the entire interface means
 * swapping providers is a config change, not a refactor.
 */
export interface StructuredRequest<S extends ZodType> {
  /** Short identifier for logs, e.g. "cluster" or "framing \"Budget vote\"". */
  label: string;
  system: string;
  prompt: string;
  schema: S;
  maxTokens?: number;
}

export abstract class LlmService {
  abstract readonly providerName: string;
  abstract readonly modelName: string;

  abstract structured<S extends ZodType>(req: StructuredRequest<S>): Promise<z.infer<S>>;
}
