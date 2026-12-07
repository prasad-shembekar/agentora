# M3 — Runtime boundary and execution foundation

## Goal
Move Agentora from agent discovery/registration toward controlled, auditable execution without coupling long-running work to the HTTP API.

## Scope in this slice
- [x] Define a validated execution request and accepted response contract.
- [x] Define execution status and append-only event envelope contracts.
- [x] Define a provider-neutral LLM completion request/result contract with OpenAI as the first supported provider.
- [x] Document component ownership, data flow, trust boundaries and staged migration.
- [ ] Add a NestJS gateway as a separate app; preserve the existing Express API during migration.
- [ ] Add a Next.js Studio app and authenticated workspace.
- [ ] Add Redis/BullMQ queue, worker lifecycle and dead-letter policy.
- [ ] Persist executions, idempotency keys and ordered history events in PostgreSQL.
- [ ] Implement OpenAI adapter, secret management, usage limits and provider error normalization.
- [ ] Add isolated execution sandbox before running publisher-controlled code.

## Acceptance gates
- No arbitrary publisher code executes in the API or worker process without an isolation boundary.
- Every execution is bound to an approved immutable agent version and a tenant-scoped installation.
- Duplicate idempotency keys cannot create duplicate executions.
- PostgreSQL is the source of truth for execution state and history; Redis is only the queue transport.
- Queue payloads contain identifiers and bounded metadata, never secrets.
- Worker retries are bounded and idempotent; terminal failures are visible in history.
- Authentication, tenant authorization, capability checks and resource limits are tested negatively as well as positively.
- CI must install with the frozen pnpm lockfile and pass build, typecheck, lint and tests.

## Dependencies and non-goals
This contract/documentation slice intentionally adds no runtime dependencies. The next implementation PR must update the pnpm lockfile together with package manifests and verify the full workspace. This milestone does not claim that hosted execution, sandboxing, OpenAI calls or background jobs are live yet.
