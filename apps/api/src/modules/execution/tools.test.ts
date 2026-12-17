import { describe, expect, it } from "vitest";
import { csvStats, githubEvidence } from "./tools.js";
describe("execution tools", () => {
  it("calculates deterministic statistics", () =>
    expect(csvStats("x,y\n1,a\n3,b")).toEqual({
      rows: 2,
      columns: [
        { name: "x", numeric: true, count: 2, min: 1, max: 3, mean: 2 },
        { name: "y", numeric: false },
      ],
    }));
  it("rejects malformed rows", () =>
    expect(() => csvStats("a,b\n1")).toThrow());
  it("rejects non-GitHub URLs", async () => {
    await expect(githubEvidence("http://localhost/pull/1")).rejects.toThrow();
  });
});
