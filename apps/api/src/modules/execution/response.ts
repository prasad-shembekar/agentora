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
const research = z
  .object({
    analysis: z.string().min(1).max(30000),
    citations: z.array(z.string().url()).max(20),
  })
  .strict();

export function modelResponseFormat(agentId: string) {
  const properties: Record<string, unknown> = { analysis: { type: "string" } };
  const required = ["analysis"];
  if (agentId === "researchpilot") {
    properties.citations = {
      type: "array",
      items: { type: "string" },
      maxItems: 20,
    };
    required.push("citations");
  }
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
  if (agentId === "datapilot") return standard.parse(parsed);
  if (agentId === "researchpilot") {
    const output = research.parse(parsed);
    const sources = z
      .object({
        papers: z.array(z.object({ url: z.string() })),
        preprints: z.array(z.object({ url: z.string() })),
        encyclopedia: z.array(z.object({ url: z.string() })),
      })
      .parse(evidence);
    const allowed = new Set([
      ...sources.papers.map((x) => x.url),
      ...sources.preprints.map((x) => x.url),
      ...sources.encyclopedia.map((x) => x.url),
    ]);
    if (output.citations.some((url) => !allowed.has(url)))
      throw new Error(
        "Research analysis included citations absent from retrieved evidence.",
      );
    return output;
  }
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
