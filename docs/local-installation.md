# Local Agentora MVP

Requires Node 22, pnpm 10, Docker Compose, internet for initial downloads and external evidence retrieval, and sufficient RAM for Ollama.
Set POSTGRES_PASSWORD in the shell before running docker compose up -d. Set DATABASE_URL with the matching URL-encoded password, ACCESS_TOKEN_SECRET to a unique random secret of at least 32 bytes, API_HOST=127.0.0.1 and API_PORT=4000 in the shell. Do not commit secrets.
Run docker compose exec ollama ollama pull qwen3:4b, pnpm install --frozen-lockfile, pnpm --filter @agent-ai-store/api db:generate, pnpm --filter @agent-ai-store/api exec prisma migrate deploy, then pnpm dev. Open http://127.0.0.1:4000. Register, sign in, install an agent, and run it. Example DataPilot input: x,y followed by newline-separated numeric rows. CodePilot accepts a public GitHub PR URL. ResearchPilot accepts a research topic.
No paid API keys are required. External APIs may rate limit requests. Local hardware and electricity costs are excluded. Keep the API bound to loopback. This is not a production multi-tenant SaaS. No third-party executable packages are run.
Troubleshooting: check /health/live and /health/ready, docker compose ps, model availability, and database credentials. Do not expose Ollama or PostgreSQL publicly. The Ollama image uses a floating tag for local development; pin a tested digest for reproducible deployment.
