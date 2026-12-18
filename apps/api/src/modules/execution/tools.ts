export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;
  const source = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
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
    headers.length === 0 ||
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
      const missing = values.length - numbers.length;
      if (!numbers.length || numbers.some((x) => !Number.isFinite(x)))
        return { name, numeric: false, missing };
      const sum = numbers.reduce((a, b) => a + b, 0);
      if (!Number.isFinite(sum)) throw new Error("Numeric overflow.");
      const sorted = [...numbers].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2
          ? sorted[middle]
          : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
      const mean = sum / numbers.length;
      const variance =
        numbers.reduce((acc, value) => acc + (value - mean) ** 2, 0) /
        numbers.length;
      return {
        name,
        numeric: true,
        count: numbers.length,
        missing,
        median,
        standardDeviation: Math.sqrt(variance),
        min: Math.min(...numbers),
        max: Math.max(...numbers),
        mean,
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
async function json(url: string, signal?: AbortSignal) {
  return boundedJson(
    await fetch(url, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
      redirect: "error",
      headers: {
        Accept: "application/json",
        "User-Agent": "Agentora-local-MVP",
      },
    }),
  );
}
export async function githubEvidence(input: string, signal?: AbortSignal) {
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
  const pr = await json(base, signal);
  const changedFiles = Number(pr.changed_files);
  if (!Number.isInteger(changedFiles) || changedFiles < 0)
    throw new Error("GitHub returned an invalid changed-file count.");
  const files: unknown[] = [];
  const limit = 100;
  for (let page = 1; page <= 4 && files.length < limit; page++) {
    const next: unknown = await json(
      base + "/files?per_page=25&page=" + page,
      signal,
    );
    if (!Array.isArray(next)) throw new Error("Unexpected GitHub file list.");
    files.push(...next);
    if (next.length < 25) break;
  }
  const reviewedFiles = files.slice(0, limit).map((value) => {
    if (typeof value !== "object" || value === null)
      throw new Error("Invalid GitHub file metadata.");
    const file = value as Record<string, unknown>;
    const filename = String(file.filename ?? "").slice(0, 400);
    const patch = typeof file.patch === "string" ? file.patch : "";
    if (!filename) throw new Error("GitHub omitted a filename.");
    return {
      filename,
      status: String(file.status ?? "unknown").slice(0, 30),
      additions: Number(file.additions ?? 0),
      deletions: Number(file.deletions ?? 0),
      patch: patch.slice(0, 1800),
      patchTruncated: patch.length > 1800 || !patch,
    };
  });
  return {
    url: input.trim(),
    title: String(pr.title ?? "Untitled PR").slice(0, 500),
    changedFiles,
    reviewedFileCount: reviewedFiles.length,
    reviewIsPartial:
      changedFiles > reviewedFiles.length ||
      reviewedFiles.some((file) => file.patchTruncated),
    limitations:
      "Only supplied public GitHub diffs are reviewed; missing or truncated patches cannot be evaluated.",
    reviewedFiles,
  };
}
export async function researchEvidence(input: string, signal?: AbortSignal) {
  const topic = input.trim().slice(0, 300);
  const crossref = new URL("https://api.crossref.org/works");
  crossref.searchParams.set("query", topic);
  crossref.searchParams.set("rows", "8");
  const wiki = new URL("https://en.wikipedia.org/w/api.php");
  wiki.search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: topic,
    srlimit: "5",
    format: "json",
  }).toString();
  const [crossrefResult, wikiResult, arxivResult] = await Promise.allSettled([
    json(crossref.toString(), signal),
    json(wiki.toString(), signal),
    arxivEvidence(topic, signal),
  ]);
  const items =
    crossrefResult.status === "fulfilled"
      ? crossrefResult.value?.message?.items
      : [];
  const papers = Array.isArray(items)
    ? items.slice(0, 8).map((paper, index) => ({
        id: index + 1,
        title: String(paper.title?.[0] ?? "Untitled").slice(0, 500),
        doi: String(paper.DOI ?? "").slice(0, 150),
        url: paper.DOI
          ? "https://doi.org/" + encodeURIComponent(String(paper.DOI))
          : "",
        year: paper.published?.["date-parts"]?.[0]?.[0] ?? null,
      }))
    : [];
  const entries =
    wikiResult.status === "fulfilled" ? wikiResult.value?.query?.search : [];
  const encyclopedia = Array.isArray(entries)
    ? entries.slice(0, 5).map((entry) => ({
        title: String(entry.title ?? "").slice(0, 300),
        url: "https://en.wikipedia.org/?curid=" + Number(entry.pageid),
        snippet: String(entry.snippet ?? "")
          .replace(/<[^>]*>/g, "")
          .slice(0, 1000),
      }))
    : [];
  const preprints = arxivResult.status === "fulfilled" ? arxivResult.value : [];
  signal?.throwIfAborted();
  if (!papers.length && !encyclopedia.length && !preprints.length)
    throw new Error("No research sources found. Try a broader topic or retry.");
  return {
    query: topic,
    papers,
    encyclopedia,
    preprints,
    sourceStatus: {
      crossref: crossrefResult.status,
      wikipedia: wikiResult.status,
      arxiv: arxivResult.status,
    },
    limitations:
      "Crossref metadata, Wikipedia snippets and arXiv abstracts are not full papers. Independent fact-checking and source reading are necessary.",
  };
}

function atomText(entry: string, key: string) {
  return (
    entry.match(
      new RegExp("<" + key + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + key + ">"),
    )?.[1] ?? ""
  )
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
export function parseArxivEntries(xml: string) {
  return Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g))
    .slice(0, 5)
    .map((match) => ({
      title: atomText(match[1] ?? "", "title").slice(0, 500),
      url: atomText(match[1] ?? "", "id").slice(0, 400),
      published: atomText(match[1] ?? "", "published").slice(0, 30),
      abstract: atomText(match[1] ?? "", "summary").slice(0, 1600),
    }))
    .filter((entry) => /^https?:\/\/arxiv\.org\/abs\//.test(entry.url));
}
async function arxivEvidence(query: string, signal?: AbortSignal) {
  const url = new URL("https://export.arxiv.org/api/query");
  url.searchParams.set(
    "search_query",
    'all:"' + query.slice(0, 180).replace(/["<>]/g, " ") + '"',
  );
  url.searchParams.set("start", "0");
  url.searchParams.set("max_results", "5");
  const response = await fetch(url, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
    redirect: "error",
    headers: {
      Accept: "application/atom+xml",
      "User-Agent": "Agentora-local-MVP",
    },
  });
  if (!response.ok) throw new Error("arXiv request failed.");
  const raw = await response.text();
  if (raw.length > 2000000) throw new Error("arXiv response too large.");
  return parseArxivEntries(raw);
}
