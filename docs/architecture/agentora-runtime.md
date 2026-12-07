# Agentora runtime architecture

## Intent
This document records the target runtime boundary represented by the Agentora architecture diagram. The marketplace and identity foundation remain the system of record; execution is an independently controlled subsystem. This is a staged target, not a claim that every box is already deployed.

## Components and responsibilities

| Layer | Component | Responsibility |
| --- | --- | --- |
| Client | Next.js | Authenticated product experience and marketplace surfaces |
| Client | Studio UI | Agent authoring, prompt configuration, testing and execution history |
| Gateway | NestJS API | Versioned HTTP boundary, validation, authentication integration and request orchestration |
| Gateway | Auth | Reuse the existing identity/session system; do not create a second user store |
| Agents | Agent Service | Resolve an installed agent version, validate its manifest and authorize requested capabilities |
| Agents | LLM Router | Provider-neutral interface, model allow-list, timeouts, token budgets and normalized errors |
| Agents | Prompt Library | Versioned prompt templates with explicit ownership and immutable revisions |
| Async | Redis Queue | Durable job handoff, bounded retries, deduplication and back-pressure |
| Async | Worker | Executes approved jobs outside the HTTP request lifecycle |
| AI + data | OpenAI adapter | Provider-specific API integration behind the LLM Router |
| AI + data | PostgreSQL | Durable users, organizations, agents, versions, installations, executions and events |
| AI + data | History | Append-only execution timeline derived from persisted execution events |

## Request/data flow
1. The client sends an authenticated execution request to the gateway.
2. The gateway validates the request and delegates authorization to the agent service.
3. The agent service resolves the exact installed immutable version and checks declared permissions and resource limits.
4. The request and initial execution event are persisted before the job is acknowledged.
5. The queue receives only an execution identifier and a versioned job envelope; secrets are resolved by the worker at execution time.
6. The worker loads the approved execution context, calls the LLM Router when required, and persists progress/result events.
7. The client reads execution status and history from the gateway. Queue state is not the source of truth.

## Security and reliability boundaries
- Never execute publisher-supplied code inside the API process.
- A marketplace listing or manifest is metadata, not proof that an artifact is safe.
- Re-check installation, version approval, tenant ownership and capability grants at execution time.
- Do not place provider keys, refresh tokens or raw secrets in queue payloads, logs or history.
- Use an idempotency key and a database uniqueness constraint to prevent duplicate submissions.
- Treat queue delivery as at-least-once; workers must be idempotent.
- Persist state transitions and event sequence numbers in PostgreSQL; Redis is transport, not durable history.
- Apply bounded retries only to transient failures. Do not retry authorization, validation or policy failures.
- Require explicit approval for privileged tools and external side effects.
- Hosted execution must eventually run in an isolated sandbox with CPU, memory, time and network egress limits. This diagram does not itself provide that sandbox.

## Incremental delivery
1. **Contract and boundary (this change):** define execution and LLM contracts; document ownership, trust boundaries and data flow.
2. **Gateway:** introduce NestJS as a separately deployable gateway after dependency and lockfile updates can be generated and verified. Keep existing Express identity/registry API available during migration.
3. **Studio:** add a Next.js app with authenticated agent workspace and execution history.
4. **Queue/worker:** add Redis/BullMQ, persisted job lifecycle, idempotent worker and dead-letter handling.
5. **LLM:** implement the OpenAI adapter behind the provider-neutral router, with timeouts, usage accounting and policy enforcement.
6. **Isolation:** add sandboxed agent execution only after threat modelling and security acceptance tests.

## Current implementation status
The existing repository currently contains an Express API, PostgreSQL/Prisma persistence, identity and registry work, and shared Zod contracts. The NestJS gateway, Next.js Studio, Redis queue, worker, prompt library and OpenAI adapter are target components and are not represented as implemented by this architecture document.
