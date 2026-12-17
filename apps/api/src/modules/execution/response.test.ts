import { describe, expect, it } from "vitest";
import { modelResponseFormat, parseModelResponse } from "./response.js";

const evidence = { reviewedFiles: [{ filename: "src/index.ts" }] };
describe("structured model responses", () => {
  it("validates real file paths in code review findings", () => {
    const response = JSON.stringify({
      analysis: "One potential issue.",
      findings: [
        {
          file: "src/index.ts",
          severity: "medium",
          description: "Possible unchecked input.",
          recommendation: "Validate external input.",
        },
      ],
    });
    expect(parseModelResponse("codepilot", response, evidence)).toHaveProperty(
      "findings",
    );
    expect(
      () => parseModelResponse(
        "codepilot",
        response.replace("src/index.ts", "secret.env"),
        evidence,
      ),
    ).toThrow();
  });
  it("rejects invented findings and extra JSON keys", () => {
    expect(() =>
      parseModelResponse("datapilot", '{"analysis":"ok","extra":1}', {}),
    ).toThrow();
    expect(() =>
      parseModelResponse("codepilot", '{"analysis":"ok"}', evidence),
    ).toThrow();
    expect(modelResponseFormat("codepilot").required).toContain("findings");
  });
});
