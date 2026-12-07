import { z } from "zod";

/** Declarative agent metadata; a listing is not executable trust. */
export const agentManifestSchema = z
  .object({
    manifestVersion: z.literal("1.0"),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,62}$/),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(500),
    version: z
      .string()
      .regex(
        /^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-[0-9A-Za-z.-]+)?$/,
      ),
    entrypoint: z.string().min(1).max(200),
    runtime: z.enum(["hosted", "local", "either"]),
    capabilities: z
      .array(z.string().regex(/^[a-z][a-z0-9:._-]{1,63}$/))
      .max(64),
    permissions: z
      .array(
        z
          .object({
            capability: z.string().min(2).max(64),
            scope: z.string().min(1).max(200),
            reason: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .max(64),
    resourceLimits: z
      .object({
        timeoutSeconds: z.number().int().min(1).max(3600),
        maxMemoryMb: z.number().int().min(64).max(8192),
        maxToolCalls: z.number().int().min(0).max(1000),
      })
      .strict(),
  })
  .strict();

export type AgentManifest = z.infer<typeof agentManifestSchema>;

export const executionStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_for_approval",
  "completed",
  "failed",
  "cancelled",
  "timed_out",
]);
export type ExecutionStatus = z.infer<typeof executionStatusSchema>;

export const executionRequestSchema = z
  .object({
    agentId: z.string().min(3).max(63),
    version: z.string().min(1).max(64),
    installationId: z.string().min(1).max(128),
    input: z.record(z.string(), z.unknown()),
  })
  .strict();
export type ExecutionRequest = z.infer<typeof executionRequestSchema>;

export * from "./execution.js";
export * from "./llm.js";
