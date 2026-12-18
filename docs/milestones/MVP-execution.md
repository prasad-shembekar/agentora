# Combined foundation and execution draft

Run Ollama locally on port 11434 and pull qwen3:4b (or choose an installed model in Settings). Apply Prisma migrations. Install an agent and run it from My Agents.
DataPilot supports simple unquoted CSV with deterministic numeric summaries; CodePilot reads up to 20 public PR files and truncated patches; ResearchPilot retrieves five Crossref metadata records, not full papers. All use real local Ollama calls. No arbitrary code execution or external model endpoints.
Limitations: synchronous requests, no cancellation or durable queue, no DuckDB or charts yet, no full research synthesis, no structured model output validation beyond text, no live verification yet. Production security gates remain open.

## Follow-up implementation

CSV supports quoted fields and multiline records. Research includes Crossref metadata and Wikipedia search excerpts. Model responses are bounded and validated. Cancellation is process-local; it is not a durable queue. Results are exportable as text. Live model and external-source validation remain required.
