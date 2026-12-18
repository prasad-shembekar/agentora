import { z } from "zod";
const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const capability = /^[a-z][a-z0-9]*(?::[a-z][a-z0-9_-]*){0,3}$/;
export const agentManifestSchema = z
  .object({
    manifestVersion: z.literal("1.0"),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,62}$/),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(500),
    version: z.string().regex(semver),
    entrypoint: z
      .string()
      .min(1)
      .max(200)
      .refine((v) => !v.startsWith("/") && !v.split("/").includes("..")),
    runtime: z.enum(["hosted", "local", "either"]),
    capabilities: z
      .array(z.string().regex(capability))
      .max(64)
      .refine((v) => new Set(v).size === v.length),
    permissions: z
      .array(
        z
          .object({
            capability: z.string().regex(capability),
            scope: z.string().trim().min(1).max(200),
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
  .strict()
  .superRefine((manifest, ctx) => {
    const allowed = new Set(manifest.capabilities);
    manifest.permissions.forEach((p, i) => {
      if (!allowed.has(p.capability))
        ctx.addIssue({
          code: "custom",
          path: ["permissions", i, "capability"],
          message: "Permission capability must be declared in capabilities.",
        });
    });
  });
export type AgentManifest = z.infer<typeof agentManifestSchema>;
