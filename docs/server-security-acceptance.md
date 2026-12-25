# Server migration — security acceptance criteria

The public static site remains a demo. Do not enter real customer data.
Proposed architecture: same-origin HTTPS application, server-side sessions, managed PostgreSQL, and server-side registry adapters. No secrets in public assets.

## Release gates
- Administrator provisions accounts; no public registration.
- Passwords hashed with Argon2id; rate-limited login; MFA for administrators.
- Secure HttpOnly SameSite session cookies, session rotation, expiry and revocation; CSRF protection.
- Server enforces roles (administrator, analyst, reviewer) and dossier-level authorization on every request.
- Audit events record actor, action, object ID, timestamp and outcome, not passwords or raw search parameters. Restrict audit access and deletion.
- Encrypt transport and storage; define retention, deletion, backup and restore procedures.
- Registry adapters use allowlisted endpoints, timeouts, quotas, explicit unavailable/partial states and lawful access.
- Test with synthetic data: unauthorized access, role bypass, CSRF, session expiry, failed registry calls, backup restoration.
- Production release requires security review, legal review and successful browser tests.

Free hosting is a preference, not a guarantee of durable storage or production suitability. No deployment or account creation is implied by this document.
