# MVP platform foundation (in progress)

The approved local-first collection is DataPilot, CodePilot and ResearchPilot. No paid provider is required. Built-in agents are trusted source-code definitions, separate from the existing unverified third-party registry. Installation is a personal workspace record, not executable package download. The catalog explicitly reports execution unavailable until PR 2.
API: GET /api/v1/catalog, GET /api/v1/catalog/:id; authenticated GET /api/v1/workspace/installations, PUT/DELETE /api/v1/workspace/installations/:id, GET/PUT /api/v1/workspace/settings.
All workspace records are scoped to the authenticated user. Model settings accept model identifiers only, not arbitrary network endpoints.
Remaining in PR 1: frontend, integration tests, security baseline and CI validation. Do not deploy publicly.
