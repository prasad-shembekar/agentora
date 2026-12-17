import { describe, expect, it } from "vitest";
import { csvStats, githubEvidence, parseCsv } from "./tools.js";
describe("execution tools", () => {
  it("calculates deterministic statistics", () =>
    expect(csvStats("x,y\n1,a\n3,b")).toEqual({
      rows: 2,
      columns: [
        { name: "x", numeric: true, count: 2, min: 1, max: 3, mean: 2 },
        { name: "y", numeric: false },
      ],
    }));
  it("supports quoted commas, escaped quotes and multiline fields", () => {
    expect(parseCsv('a,b\n"hello, world","a""b"\n"x\ny",2')).toEqual([
      ["a", "b"],
      ["hello, world", 'a"b'],
      ["x\ny", "2"],
    ]);
    expect(() => parseCsv('a\n"unfinished')).toThrow();
  });
  it("rejects malformed rows", () =>
    expect(() => csvStats("a,b\n1")).toThrow());
  it("rejects non-GitHub URLs", async () => {
    await expect(githubEvidence("http://localhost/pull/1")).rejects.toThrow();
  });
});
