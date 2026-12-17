# M1/M2 Security Gates

## Implemented in this milestone branch

- [x] Member-only organization listing/detail.
- [x] OWNER/ADMIN authorization for organization updates and membership administration.
- [x] Owner protection: owner cannot be removed or demoted through member routes.
- [x] One-time invitation token generation; only SHA-256 hash persisted.
- [x] Invitation expiry, email binding and atomic single-use acceptance.
- [x] Organization audit event records.
- [x] Public discovery limited to published agents.
- [x] Platform moderation gated by explicit email allowlist and transactional status updates.

## Still required before production exposure

- [ ] Invitation email delivery and verified sender/domain configuration.
- [ ] Upload bytes into private quarantine storage and independently calculate digest server-side.
- [ ] Trusted Ed25519 publisher keys, rotation/revocation and signature verification.
- [ ] Archive extraction safeguards, malware and dependency scanning.
- [ ] Database-level immutable version enforcement after publication.
- [ ] Email verification, account recovery, OAuth authorization-code + PKCE and MFA/TOTP.
- [ ] Authentication abuse/rate limits and refresh-token cookie/CSRF hardening.
- [ ] PostgreSQL integration tests and authorization-negative tests across every tenant boundary.
- [ ] Tamper-evident audit export/retention and production monitoring.
