const $ = (id) => document.getElementById(id);
let token = "",
  refresh = "",
  view = "market",
  agents = [],
  installed = new Set();
const status = (message) => {
  $("status").textContent = message;
};
async function api(path, method = "GET", body, retry = true) {
  const response = await fetch("/api/v1" + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (
    response.status === 401 &&
    refresh &&
    retry &&
    !path.startsWith("/auth/")
  ) {
    const next = await api(
      "/auth/refresh",
      "POST",
      { refreshToken: refresh },
      false,
    );
    token = next.accessToken;
    refresh = next.refreshToken;
    return api(path, method, body, false);
  }
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || "Request failed");
  return result.data;
}
function renderStatsChart(evidence) {
  const cols = (evidence?.columns || [])
    .filter(
      (column) =>
        column.numeric &&
        Number.isFinite(column.mean) &&
        Number.isFinite(column.min),
    )
    .slice(0, 12);
  const panel = el("section", "");
  panel.className = "chart-panel";
  panel.append(el("h3", "Verified CSV statistics"));
  if (!cols.length) {
    panel.append(el("p", "No numeric columns to chart."));
    return panel;
  }
  const max = Math.max(1, ...cols.map((x) => Math.abs(x.mean)));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 600 250");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Mean values for numeric CSV columns");
  const detail = el("p", "Select a bar to inspect its verified values.");
  cols.forEach((column, index) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    const height = Math.max(2, Math.round((Math.abs(column.mean) / max) * 175));
    node.setAttribute("x", String(20 + index * (560 / cols.length)));
    node.setAttribute("y", String(190 - height));
    node.setAttribute("height", String(height));
    node.setAttribute("width", String(Math.max(8, 480 / cols.length)));
    node.setAttribute("fill", "#7a6af4");
    node.setAttribute("rx", "4");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", column.name + ": mean " + column.mean);
    const update = () => {
      detail.textContent =
        column.name +
        " · count " +
        column.count +
        " · mean " +
        column.mean.toFixed(3) +
        " · min " +
        column.min +
        " · max " +
        column.max;
    };
    node.addEventListener("click", update);
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") update();
    });
    svg.append(node);
    const label = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "text",
    );
    label.setAttribute("x", String(20 + index * (560 / cols.length)));
    label.setAttribute("y", "220");
    label.setAttribute("fill", "#e2e8f0");
    label.setAttribute("font-size", "11");
    label.textContent = column.name.slice(0, 12);
    svg.append(label);
  });
  panel.append(svg, detail);
  return panel;
}
function externalLink(label, address) {
  const node = document.createElement("a");
  const destination = new URL(address);
  if (destination.protocol !== "https:")
    throw new Error("Unsafe external link.");
  node.href = destination.href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  node.textContent = label;
  return node;
}
function renderAgentResult(agentId, result) {
  const panel = el("section", "");
  panel.className = "agent-result";
  panel.append(
    el("h3", "Agent analysis"),
    el("p", result.analysis || "No analysis returned."),
  );
  if (agentId === "datapilot") {
    const evidence = result.evidence;
    panel.append(el("h3", "Verified data overview"));
    panel.append(
      el(
        "p",
        evidence.rows + " data rows · " + evidence.columns.length + " columns",
      ),
    );
    const table = el("table", "");
    const head = el("tr", "");
    for (const label of [
      "Column",
      "Count",
      "Missing",
      "Min",
      "Max",
      "Mean",
      "Median",
      "Std. dev.",
    ])
      head.append(el("th", label));
    table.append(head);
    for (const column of evidence.columns) {
      const row = el("tr", "");
      for (const value of [
        column.name,
        column.count ?? "—",
        column.missing ?? 0,
        column.min ?? "—",
        column.max ?? "—",
        column.mean ?? "—",
        column.median ?? "—",
        column.standardDeviation ?? "—",
      ])
        row.append(el("td", String(value)));
      table.append(row);
    }
    const scroll = el("div", "");
    scroll.className = "table-scroll";
    scroll.append(table);
    panel.append(scroll);
  }
  if (agentId === "codepilot") {
    const evidence = result.evidence;
    panel.append(
      el("h3", "PR review coverage"),
      el(
        "p",
        evidence.reviewedFileCount +
          " of " +
          evidence.changedFiles +
          " changed files inspected.",
      ),
    );
    if (evidence.reviewIsPartial)
      panel.append(
        el(
          "p",
          "Partial review: some files or patches were unavailable or truncated.",
        ),
      );
    const findings = result.findings || [];
    panel.append(el("h3", findings.length + " review findings"));
    if (!findings.length)
      panel.append(
        el(
          "p",
          "No findings were identified in the supplied evidence. This does not guarantee the absence of defects.",
        ),
      );
    for (const finding of findings) {
      const card = el("article", "");
      card.append(
        el("strong", finding.severity.toUpperCase() + " · " + finding.file),
        el("p", finding.description),
        el("p", "Recommendation: " + finding.recommendation),
      );
      panel.append(card);
    }
  }
  if (agentId === "researchpilot") {
    const evidence = result.evidence;
    panel.append(el("h3", "Source-backed research"));
    const sourceCount =
      evidence.papers.length +
      evidence.encyclopedia.length +
      evidence.preprints.length;
    panel.append(
      el(
        "p",
        sourceCount +
          " sources retrieved. Check originals before citing claims.",
      ),
    );
    const section = (heading, records, address) => {
      if (!records.length) return;
      const list = el("ul", "");
      for (const record of records) {
        const item = el("li", "");
        const url = address(record);
        const label = record.title || "Untitled source";
        if (url) item.append(externalLink(label, url));
        else item.append(el("span", label));
        if (record.year) item.append(el("span", " (" + record.year + ")"));
        if (record.doi) item.append(el("span", " · DOI: " + record.doi));
        if (record.abstract) item.append(el("p", record.abstract));
        list.append(item);
      }
      panel.append(el("h4", heading), list);
    };
    section(
      "Published works (Crossref)",
      evidence.papers,
      (paper) => paper.url,
    );
    section("Preprints (arXiv)", evidence.preprints, (paper) => paper.url);
    section(
      "Background (Wikipedia)",
      evidence.encyclopedia,
      (entry) => entry.url,
    );
    if (result.citations?.length) {
      const citations = el("ul", "");
      for (const url of result.citations) {
        const entry = el("li", "");
        entry.append(externalLink(url, url));
        citations.append(entry);
      }
      panel.append(el("h4", "Citations used"), citations);
    }
    panel.append(el("p", evidence.limitations));
  }
  return panel;
}
function el(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(text, action) {
  const node = el("button", text);
  node.type = "button";
  node.onclick = () => run(action);
  return node;
}
async function run(action) {
  try {
    await action();
  } catch (error) {
    status(error.message);
  }
}
async function render() {
  $("auth").hidden = !!token;
  $("logout").hidden = !token;
  agents = (await api("/catalog")).agents;
  installed = new Set(
    token
      ? (await api("/workspace/installations")).installations.map(
          (x) => x.agentId,
        )
      : [],
  );
  const content = $("content");
  content.replaceChildren();
  if (view === "settings") {
    if (!token) {
      content.append(el("p", "Sign in to configure your local model."));
      return;
    }
    const data = await api("/workspace/settings");
    const panel = el("article", "");
    panel.append(el("h2", "Local model"));
    const label = el("label", "Ollama model identifier");
    const input = el("input", "");
    input.value = data.model;
    label.append(input);
    panel.append(
      label,
      button("Save model", async () => {
        await api("/workspace/settings", "PUT", { model: input.value });
        status("Model preference saved.");
      }),
    );
    const local = await api("/workspace/ollama");
    const readiness = el(
      "p",
      local.reachable
        ? (local.installed ? "Ollama ready: " : "Model not installed: ") +
            local.model
        : "Ollama is not running. Start it locally and download the chosen model.",
    );
    const hint = el("code", "ollama pull " + data.model);
    panel.append(readiness);
    if (!local.installed) panel.append(hint);
    content.append(panel);
    return;
  }
  if (view === "installed" && !token) {
    content.append(el("p", "Sign in to view your installed agents."));
    return;
  }
  const visible = agents.filter(
    (a) => view !== "installed" || installed.has(a.id),
  );
  if (view === "installed" && token) {
    const history = el("article", "");
    history.append(el("h2", "Recent executions"));
    const data = await api("/workspace/executions");
    for (const item of data.runs) {
      const detail = el("details", "");
      const timeline = el("ol", "");
      detail.append(
        el("summary", item.agentId + " · " + item.status),
        timeline,
        el("pre", item.output ?? ""),
      );
      detail.addEventListener("toggle", () => {
        if (!detail.open || timeline.childElementCount) return;
        run(async () => {
          const details = await api(
            "/workspace/executions/" + encodeURIComponent(item.id),
          );
          for (const event of details.run.events) {
            timeline.append(
              el(
                "li",
                event.phase +
                  " · " +
                  new Date(event.createdAt).toLocaleString(),
              ),
            );
          }
        });
      });
      history.append(detail);
    }
    content.append(history);
  }
  if (!visible.length) content.append(el("p", "No installed agents yet."));
  for (const agent of visible) {
    const card = el("article", "");
    card.append(
      el("small", agent.category + " · v" + agent.version),
      el("h2", agent.name),
      el("p", agent.description),
      el("p", "Permissions: " + agent.permissions.join(", ")),
      el("small", "Local Ollama required."),
    );
    const active = installed.has(agent.id);
    const action = button(
      active ? "Uninstall" : "Install to workspace",
      async () => {
        if (!token) {
          status("Sign in to install agents.");
          return;
        }
        await api(
          "/workspace/installations/" + agent.id,
          active ? "DELETE" : "PUT",
        );
        status(active ? "Agent uninstalled." : "Agent installed.");
        await render();
      },
    );
    card.append(el("p", ""), action);
    if (active && token) {
      const label = el(
        "label",
        agent.id === "datapilot"
          ? "Paste CSV data"
          : agent.id === "codepilot"
            ? "Public GitHub PR URL"
            : "Research topic",
      );
      const input = el("textarea", "");
      label.append(input);
      const output = el("pre", "");
      const viz = el("div", "");
      const detailPanel = el("div", "");
      const execute = button("Run agent", async () => {
        execute.disabled = true;
        output.textContent = "Running…";
        try {
          const data = await api("/workspace/executions", "POST", {
            agentId: agent.id,
            input: input.value,
          });
          const result =
            data.run.status === "CANCELLED"
              ? null
              : JSON.parse(data.run.output);
          output.textContent = result
            ? JSON.stringify(result, null, 2)
            : "Execution cancelled.";
          viz.replaceChildren();
          detailPanel.replaceChildren();
          if (result) detailPanel.append(renderAgentResult(agent.id, result));
          if (agent.id === "datapilot" && result)
            viz.append(renderStatsChart(result.evidence));
        } catch (error) {
          output.textContent = error.message;
        } finally {
          execute.disabled = false;
        }
      });
      const cancel = button("Cancel active run", async () => {
        await api("/workspace/executions/cancel", "POST");
        status("Cancellation requested.");
      });
      const download = button("Download result", () => {
        const url = URL.createObjectURL(
          new Blob([output.textContent], { type: "text/plain" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = agent.id + "-result.txt";
        link.click();
        URL.revokeObjectURL(url);
      });
      if (agent.id === "datapilot") {
        const file = el("input", "");
        file.type = "file";
        file.accept = ".csv,text/csv";
        file.onchange = () =>
          run(async () => {
            const selected = file.files[0];
            if (!selected) return;
            if (selected.size > 100000) throw new Error("CSV is too large.");
            input.value = await selected.text();
          });
        card.append(file);
      }
      const technical = el("details", "");
      technical.append(el("summary", "Technical JSON"), output);
      card.append(
        label,
        execute,
        cancel,
        download,
        detailPanel,
        viz,
        technical,
      );
    }
    content.append(card);
  }
}
for (const id of ["market", "installed", "settings"])
  $(id).onclick = () =>
    run(async () => {
      view = id;
      await render();
    });
$("login").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const data = await api(
      "/auth/login",
      "POST",
      Object.fromEntries(new FormData(e.target)),
    );
    token = data.accessToken;
    refresh = data.refreshToken;
    e.target.reset();
    status("Signed in.");
    await render();
  });
};
$("register").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    await api(
      "/auth/register",
      "POST",
      Object.fromEntries(new FormData(e.target)),
    );
    e.target.reset();
    status("Account created. Sign in to continue.");
  });
};
$("logout").onclick = () =>
  run(async () => {
    try {
      await api("/auth/logout", "POST", { refreshToken: refresh });
    } finally {
      token = "";
      refresh = "";
      view = "market";
      await render();
      status("Signed out.");
    }
  });
run(render);
