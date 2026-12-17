import { z } from "zod";

const finding = z
  .object({
    file: z.string().min(1).max(400),
    severity: z.enum(["critical", "high", "medium", "low", "info"]),
    description: z.string().min(1).max(1200),
    recommendation: z.string().min(1).max(1200),
  })
  .strict();

const codeReview = z
  .object({
    analysis: z.string().min(1).max(30000),
    findings: z.array(finding).max(20),
  })
  .strict();
const standard = z.object({ analysis: z.string().min(1).max(30000) }).strict();

export function modelResponseFormat(agentId: string) {
  const properties: Record<string, unknown> = { analysis: { type: "string" } };
  const required = ["analysis"];
  if (agentId === "codepilot") {
    properties.findings = {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        properties: {
          file: { type: "string" },
          severity: {
            type: "string",
            enum: ["critical", "high", "medium", "low", "info"],
          },
          description: { type: "string" },
          recommendation: { type: "string" },
        },
        required: ["file", "severity", "description", "recommendation"],
        additionalProperties: false,
      },
    };
    required.push("findings");
  }
  return { type: "object", properties, required, additionalProperties: false };
}

export function parseModelResponse(
  agentId: string,
  text: string,
  evidence: unknown,
) {
  const parsed: unknown = JSON.parse(text);
  if (agentId !== "codepilot") return standard.parse(parsed);
  const result = codeReview.parse(parsed);
  const files = new Set(
    z
      .object({
        reviewedFiles: z.array(z.object({ filename: z.string() })),
      })
      .parse(evidence)
      .reviewedFiles.map((file) => file.filename),
  );
  if (result.findings.some((item) => !files.has(item.file))) {
    throw new Error(
      "Code review referenced a file outside retrieved evidence.",
    );
  }
  return result;
}
