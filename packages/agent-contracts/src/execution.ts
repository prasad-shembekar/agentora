import { z } from "zod";

export const runtimeExecutionStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_for_approval",
  "completed",
  "failed",
  "cancelled",
  "timed_out",
]);
export type RuntimeExecutionStatus = z.infer<
  typeof runtimeExecutionStatusSchema
>;

export const submitExecutionRequestSchema = z
  .object({
    agentId: z.string().min(3).max(63),
    version: z.string().min(1).max(64),
    installationId: z.string().min(1).max(128),
    input: z.record(z.string(), z.unknown()),
    idempotencyKey: z.string().min(16).max(128),
  })
  .strict();
export type SubmitExecutionRequest = z.infer<
  typeof submitExecutionRequestSchema
>;

export const queuedExecutionResponseSchema = z
  .object({
    executionId: z.string().uuid(),
    status: z.literal("queued"),
    acceptedAt: z.string().datetime(),
  })
  .strict();
export type QueuedExecutionResponse = z.infer<
  typeof queuedExecutionResponseSchema
>;

export const executionHistoryEventSchema = z
  .object({
    eventId: z.string().uuid(),
    executionId: z.string().uuid(),
    sequence: z.number().int().nonnegative(),
    occurredAt: z.string().datetime(),
    type: z.enum([
      "execution.started",
      "execution.progress",
      "execution.waiting_for_approval",
      "execution.completed",
      "execution.failed",
      "execution.cancelled",
    ]),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();
export type ExecutionHistoryEvent = z.infer<
  typeof executionHistoryEventSchema
>;
