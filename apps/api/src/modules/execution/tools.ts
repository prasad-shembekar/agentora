export function csvStats(input: string) {
  // Deliberately limited to unquoted, comma-separated numeric tables.
  if (input.includes('"'))
    throw new Error(
      "Quoted CSV is not supported in this initial implementation.",
    );
  const lines = input.trim().split(/\r?\n/);
  const headers = (lines.shift() ?? "").split(",").map((x) => x.trim());
  if (
    !lines.length ||
    lines.length > 5000 ||
    headers.length > 50 ||
    headers.some((x) => !x) ||
    new Set(headers).size !== headers.length
  )
    throw new Error("Invalid CSV dimensions or headers.");
  const rows = lines.map((line) => line.split(",").map((x) => x.trim()));
  if (rows.some((row) => row.length !== headers.length))
    throw new Error("Inconsistent CSV columns.");
  return {
    rows: rows.length,
    columns: headers.map((name, i) => {
      const values = rows.map((row) => row[i] ?? "");
      const numbers = values.filter((x) => x !== "").map(Number);
      if (!numbers.length || numbers.some((x) => !Number.isFinite(x)))
        return { name, numeric: false };
      const sum = numbers.reduce((a, b) => a + b, 0);
      if (!Number.isFinite(sum)) throw new Error("Numeric overflow.");
      return {
        name,
        numeric: true,
        count: numbers.length,
        min: Math.min(...numbers),
        max: Math.max(...numbers),
        mean: sum / numbers.length,
      };
    }),
  };
}
async function json(url: string) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    headers: { Accept: "application/json", "User-Agent": "Agentora-local-MVP" },
  });
  if (!response.ok)
    throw new Error("External source unavailable: " + response.status);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty response.");
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2000000) throw new Error("Source response too large.");
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel();
  }
}
export async function githubEvidence(input: string) {
  const match =
    /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9][0-9]*)\/?$/.exec(
      input.trim(),
    );
  if (!match || [match[1], match[2]].some((x) => x === "." || x === ".."))
    throw new Error("Enter a public GitHub pull request URL.");
  const base =
    "https://api.github.com/repos/" +
    match[1] +
    "/" +
    match[2] +
    "/pulls/" +
    match[3];
  const pr = await json(base);
  const files = await json(base + "/files?per_page=20");
  if (!Array.isArray(files)) throw new Error("Unexpected GitHub response.");
  return {
    url: input.trim(),
    title: String(pr.title).slice(0, 500),
    changedFiles: pr.changed_files,
    reviewedFiles: files
      .slice(0, 20)
      .map((f) => ({
        filename: String(f.filename),
        patch: String(f.patch ?? "").slice(0, 2500),
      })),
  };
}
export async function researchEvidence(input: string) {
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query", input.slice(0, 500));
  url.searchParams.set("rows", "5");
  const result = await json(url.toString());
  const items = result.message?.items;
  if (!Array.isArray(items)) throw new Error("Unexpected research response.");
  return items.map((x, i) => ({
    id: i + 1,
    title: String(x.title?.[0] ?? "Untitled"),
    doi: String(x.DOI ?? ""),
    year: x.published?.["date-parts"]?.[0]?.[0] ?? null,
  }));
}
