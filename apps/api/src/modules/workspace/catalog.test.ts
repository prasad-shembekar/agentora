import { describe, expect, it } from "vitest";
import { catalog, findBuiltin } from "./catalog.js";
describe("trusted builtin catalog", () => {
  it("contains exactly the approved agents", () => {
    expect(catalog.map((a) => a.id)).toEqual([
      "datapilot",
      "codepilot",
      "researchpilot",
    ]);
  });
  it("rejects unknown and prototype identifiers", () => {
    for (const id of ["unknown", "__proto__", null, {}])
      expect(findBuiltin(id)).toBeUndefined();
  });
  it("advertises local execution", () => {
    expect(catalog.every((a) => a.executable && a.runtime === "local")).toBe(
      true,
    );
  });
});
