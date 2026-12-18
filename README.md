# Agent AI Store

**Discover. Build. Publish. Install. Run.**

Agent AI Store is an AI agent marketplace and execution platform. Creators publish versioned agent packages; users discover, install, configure and execute agents through hosted or local runtimes.

## Product principles

- Marketplace distribution is separate from agent execution.
- A listing is not permission to execute arbitrary publisher code.
- Hosted and user-controlled local execution are first-class modes.
- Model providers and tools are accessed through typed adapters.
- Permissions follow least privilege, with auditable execution and resource budgets.
- Published versions are immutable; changes create a new version.

## Repository status

Milestone 0 foundation is in progress. M1 identity/organization and M2 registry baselines are being implemented on feature branches. Consult docs/milestones and docs/security for scope and outstanding acceptance gates.

## Deployment architecture

![Agentora zero-cost deployment architecture: Caddy HTTPS proxy, Node.js API and web UI, PostgreSQL, Ollama, and the three agents](docs/images/agentora-deployment-architecture.svg)

*Target self-hosted deployment topology. This diagram describes the intended architecture; it does not imply that an internet-facing deployment is currently live.*

## Local development

1. Install Node.js 22 and pnpm 10.
2. Copy .env.example to .env and set a unique ACCESS_TOKEN_SECRET (at least 32 bytes).
3. Start PostgreSQL and create the configured database.
4. Run pnpm install.
5. Run pnpm --filter @agent-ai-store/api db:generate.
6. Apply migrations with pnpm --filter @agent-ai-store/api exec prisma migrate deploy.
7. Run pnpm dev.

## Security

Do not expose the current API publicly until the outstanding M1/M2 security gates are closed. In particular, organization and registry endpoints require production role/tenant authorization, and agent artifacts require verified ingestion and signatures.

## Architecture & Governance Specification

A formal technical note documenting Agentora's four-tier organizational RBAC model, strict Zod manifest guardrails, security release gates, architectural invariants, and proposed Milestone M3 execution-trace schema is archived on Zenodo:  
**Shembekar, P. M.** (2026). _Agentora: Governance-First Agent Marketplace Architecture, RBAC Model, and Execution Trace Specification_ (v1.0.0). Zenodo. https://doi.org/10.5281/zenodo.25104846

## License

All rights reserved. No license has been granted for reuse or redistribution.
