import { z } from "zod";

export const llmProviderSchema = z.enum(["openai"]);
export type LlmProvider = z.infer<typeof llmProviderSchema>;

export const llmMessageSchema = z
  .object({
    role: z.enum(["system", "user", "assistant"]),
    content: z.string().max(100_000),
  })
  .strict();

export const llmCompletionRequestSchema = z
  .object({
    provider: llmProviderSchema.default("openai"),
    model: z.string().min(1).max(120),
    messages: z.array(llmMessageSchema).min(1).max(100),
    temperature: z.number().min(0).max(2).optional(),
    maxOutputTokens: z.number().int().min(1).max(32_000),
    timeoutMs: z.number().int().min(1_000).max(120_000).default(30_000),
    executionId: z.string().uuid(),
  })
  .strict();
export type LlmCompletionRequest = z.infer<
  typeof llmCompletionRequestSchema
>;

export const llmCompletionResultSchema = z
  .object({
    provider: llmProviderSchema,
    model: z.string(),
    text: z.string(),
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
    finishReason: z.string().optional(),
  })
  .strict();
export type LlmCompletionResult = z.infer<
  typeof llmCompletionResultSchema
>;
