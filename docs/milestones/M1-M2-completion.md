# M1/M2 completion implementation notes

## Included in this milestone branch

- Organization listing and detail endpoints scoped to the authenticated member.
- Organization updates and member listing.
- Membership role changes restricted to OWNER/ADMIN with protection against changing or removing the OWNER.
- Member self-removal (except OWNER) and controlled administrator removal.
- Organization invitations with random one-time token, SHA-256 token hash at rest, seven-day expiry, email binding, atomic single-use acceptance, revoke-state fields and audit events.
- Organization audit event persistence for implemented organization actions.
- Public published-agent browse/search/detail endpoints with bounded pagination.
- Platform moderation queue and approve/reject transitions gated by PLATFORM_ADMIN_EMAILS.
- Transactional submission review and agent publication state update.

## API additions

- GET /api/v1/organizations
- GET/PATCH /api/v1/organizations/:organizationId
- GET /api/v1/organizations/:organizationId/members
- PATCH/DELETE /api/v1/organizations/:organizationId/members/:userId
- POST /api/v1/organizations/:organizationId/invitations
- POST /api/v1/invitations/accept
- GET /api/v1/agents?q=&page=&pageSize=
- GET /api/v1/agents/:agentId
- GET /api/v1/admin/submissions
- POST /api/v1/admin/submissions/:submissionId/review

## Explicit release gates still open

This milestone does not pretend to solve controls that require infrastructure or external trust material:

- Invitation email delivery needs a configured email provider; create endpoint returns the one-time token for a trusted delivery integration.
- Artifact bytes are not uploaded to a quarantine object store and SHA-256 is not independently computed from uploaded bytes by this API.
- Ed25519 trusted publisher key management, key rotation, malware/dependency scanning and archive inspection remain open.
- Email verification, account recovery, OAuth/PKCE, MFA/TOTP, login/refresh abuse rate limiting and secure cookie/CSRF transport remain open.
- Audit records are append-only by application convention, not tamper-evident/WORM.
- PostgreSQL-backed integration tests and negative authorization tests must pass in CI before release.

## Configuration

Set PLATFORM_ADMIN_EMAILS to a comma-separated list of trusted platform moderator email addresses. If unset, moderation endpoints deny all users. Protect this setting as a production secret/configuration value.
