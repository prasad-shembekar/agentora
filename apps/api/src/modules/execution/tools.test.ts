import { describe, expect, it } from "vitest";
import {
  csvStats,
  githubEvidence,
  researchEvidence,
  parseCsv,
  parseArxivEntries,
} from "./tools.js";
describe("execution tools", () => {
  it("calculates deterministic statistics", () =>
    expect(csvStats("x,y\n1,a\n3,b")).toEqual({
      rows: 2,
      columns: [
        {
          name: "x",
          numeric: true,
          count: 2,
          missing: 0,
          median: 2,
          standardDeviation: 1,
          min: 1,
          max: 3,
          mean: 2,
        },
        { name: "y", numeric: false, missing: 0 },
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
  it("extracts bounded arXiv metadata and abstracts", () => {
    expect(
      parseArxivEntries(
        "<feed><entry><id>https://arxiv.org/abs/2512.12345</id><title>Test &amp; verify</title><published>2025-12-01</published><summary>An abstract.</summary></entry></feed>",
      ),
    ).toEqual([
      {
        title: "Test & verify",
        url: "https://arxiv.org/abs/2512.12345",
        published: "2025-12-01",
        abstract: "An abstract.",
      },
    ]);
  });
  it("reports missing data and robust distribution statistics", () => {
    const result = csvStats("value,group\n1,a\n,\n5,c");
    expect(result.rows).toBe(3);
    expect(result.columns[0]).toMatchObject({
      name: "value",
      count: 2,
      missing: 1,
      median: 3,
      mean: 3,
    });
    expect(result.columns[1]).toMatchObject({
      name: "group",
      numeric: false,
      missing: 1,
    });
  });
  it("supports CR-only CSV and rejects extra columns", () => {
    expect(csvStats("value\r3\r4").rows).toBe(2);
    expect(() => csvStats("x,y\n1,2,3")).toThrow();
  });
  it("paginates GitHub PR file evidence and flags partial diffs", async () => {
    const original = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL) => {
      const target = String(url);
      calls.push(target);
      const content = !target.includes("/files?")
        ? { title: "Example change", changed_files: 30 }
        : target.includes("page=1")
          ? Array.from({ length: 25 }, (_, i) => ({
              filename: "src/file" + i + ".ts",
              patch: "+export const value = " + i,
              additions: 1,
              deletions: 0,
              status: "modified",
            }))
          : Array.from({ length: 5 }, (_, i) => ({
              filename: "src/extra" + i + ".ts",
              patch: "+export const extra = " + i,
              additions: 1,
              deletions: 0,
              status: "modified",
            }));
      return new Response(JSON.stringify(content), { status: 200 });
    }) as typeof fetch;
    try {
      const result = await githubEvidence(
        "https://github.com/test/repo/pull/12",
      );
      expect(result.reviewedFileCount).toBe(30);
      expect(result.reviewIsPartial).toBe(false);
      expect(calls.some((url) => url.includes("page=2"))).toBe(true);
    } finally {
      globalThis.fetch = original;
    }
  });
  it("rejects malformed rows", () =>
    expect(() => csvStats("a,b\n1")).toThrow());
  it("rejects an already aborted GitHub evidence request", async () => {
    const abort = new AbortController();
    abort.abort();
    const result = githubEvidence(
      "https://github.com/example/repo/pull/1",
      abort.signal,
    );
    await expect(result).rejects.toThrow();
  });
  it("continues research when Crossref or arXiv is unavailable", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL) => {
      if (String(url).includes("wikipedia.org")) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                {
                  title: "Test topic",
                  pageid: 42,
                  snippet: "Useful background",
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      throw new Error("Provider unreachable");
    }) as typeof fetch;
    try {
      const result = await researchEvidence("test topic");
      expect(result.encyclopedia).toHaveLength(1);
      expect(result.papers).toEqual([]);
      expect(result.preprints).toEqual([]);
      expect(result.sourceStatus.crossref).toBe("rejected");
      expect(result.sourceStatus.wikipedia).toBe("fulfilled");
    } finally {
      globalThis.fetch = original;
    }
  });
  it("fails clearly when no research source responds", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("Provider unreachable");
    }) as typeof fetch;
    try {
      await expect(researchEvidence("test topic")).rejects.toThrow(
        "No research sources",
      );
    } finally {
      globalThis.fetch = original;
    }
  });
  it("rejects non-GitHub URLs", async () => {
    await expect(githubEvidence("http://localhost/pull/1")).rejects.toThrow();
  });
});
