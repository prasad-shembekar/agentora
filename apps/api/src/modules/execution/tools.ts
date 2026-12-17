export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  const source = input.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += ch;
    } else if (ch === "," || ch === "\n") {
      row.push(field);
      field = "";
      closed = false;
      if (ch === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (ch === '"' && !field && !closed) {
      quoted = true;
    } else {
      if (closed || ch === '"') throw new Error("Invalid CSV quoting.");
      field += ch;
    }
  }
  if (quoted) throw new Error("Unclosed CSV quote.");
  if (row.length || field || closed) rows.push([...row, field]);
  return rows;
}
export function csvStats(input: string) {
  const lines = parseCsv(input);
  const headers = (lines.shift() ?? []).map((x) => x.trim());
  if (
    !lines.length ||
    lines.length > 5000 ||
    headers.length > 50 ||
    headers.some((x) => !x) ||
    new Set(headers).size !== headers.length
  )
    throw new Error("Invalid CSV dimensions or headers.");
  const rows = lines.map((line) => line.map((x) => x.trim()));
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
export async function boundedJson(response: Response) {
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
async function json(url: string) {
  return boundedJson(
    await fetch(url, {
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      headers: { Accept: "application/json", "User-Agent": "Agentora-local-MVP" },
    }),
  );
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
    reviewedFiles: files.slice(0, 20).map((f) => ({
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
  const papers = items.map((x, i) => ({
    id: i + 1,
    title: String(x.title?.[0] ?? "Untitled"),
    doi: String(x.DOI ?? ""),
    year: x.published?.["date-parts"]?.[0]?.[0] ?? null,
  }));
  const wiki = new URL("https://en.wikipedia.org/w/api.php");
  wiki.search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: input.slice(0, 500),
    srlimit: "5",
    format: "json",
  }).toString();
  const encyclopedia = await json(wiki.toString()).catch(() => null);
  const entries = encyclopedia?.query?.search;
  return {
    papers,
    encyclopedia: Array.isArray(entries)
      ? entries.slice(0, 5).map((entry) => ({
          title: String(entry.title).slice(0, 300),
          url: "https://en.wikipedia.org/?curid=" + Number(entry.pageid),
          snippet: String(entry.snippet ?? "")
            .replace(/<[^>]*>/g, "")
            .slice(0, 1000),
        }))
      : [],
    limitations: "Crossref metadata and Wikipedia search excerpts, not full papers.",
  };
}
