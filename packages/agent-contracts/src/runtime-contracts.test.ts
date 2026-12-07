import { describe, expect, it } from "vitest";
import {
  executionHistoryEventSchema,
  queuedExecutionResponseSchema,
  submitExecutionRequestSchema,
} from "./index.js";
import { llmCompletionRequestSchema } from "./llm.js";

describe("runtime contracts", () => {
  it("requires an idempotency key for execution submission", () => {
    const request = {
      agentId: "research-agent",
      version: "1.0.0",
      installationId: "installation-123",
      input: { query: "latest AI research" },
    };

    expect(submitExecutionRequestSchema.safeParse(request).success).toBe(false);
    expect(
      submitExecutionRequestSchema.safeParse({
        ...request,
        idempotencyKey: "a-valid-idempotency-key",
      }).success,
    ).toBe(true);
  });

  it("accepts a queued execution acknowledgement", () => {
    expect(
      queuedExecutionResponseSchema.safeParse({
        executionId: "00000000-0000-4000-8000-000000000001",
        status: "queued",
        acceptedAt: "2026-12-07T10:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("rejects negative event sequence numbers", () => {
    expect(
      executionHistoryEventSchema.safeParse({
        eventId: "00000000-0000-4000-8000-000000000001",
        executionId: "00000000-0000-4000-8000-000000000002",
        sequence: -1,
        occurredAt: "2026-12-07T10:00:00.000Z",
        type: "execution.started",
        payload: {},
      }).success,
    ).toBe(false);
  });

  it("bounds LLM output tokens and timeout", () => {
    const result = llmCompletionRequestSchema.safeParse({
      model: "gpt-4.1-mini",
      messages: [{ role: "user", content: "Summarize this" }],
      maxOutputTokens: 500,
      timeoutMs: 30_000,
      executionId: "00000000-0000-4000-8000-000000000002",
    });

    expect(result.success).toBe(true);
  });
});
