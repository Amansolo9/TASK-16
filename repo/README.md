Project type: fullstack

# Continuum Learning Center Platform (Offline LAN)

This repository contains a Dockerized offline-first fullstack implementation:

- Svelte web UI (`apps/web`)
- Fastify API (`apps/backend`)
- Background worker (`apps/worker`)
- PostgreSQL system of record + Redis queue/rate-limit backend

## One-command startup

No `.env` file is required. `docker-compose.yml` ships with safe development defaults for every variable the stack needs.

```bash
docker-compose up
```

The space-form is equivalent if you are on the Docker Compose V2 CLI:

```bash
docker compose up --build
```

### Overriding configuration (production, CI, CodeBuild)

All tunable variables use `${VAR:-default}` syntax in `docker-compose.yml`, so any shell-exported variable wins over the bundled default. In AWS CodeBuild (or any CI), inject secrets natively — no file materialization needed:

```yaml
# buildspec.yml
env:
  secrets-manager:
    APP_DB_ENCRYPTION_KEY: continuum/prod:APP_DB_ENCRYPTION_KEY
    BOOTSTRAP_ADMIN_TOKEN: continuum/prod:BOOTSTRAP_ADMIN_TOKEN
phases:
  build:
    commands:
      - docker compose up --build -d
```

**Production requirement:** `APP_DB_ENCRYPTION_KEY` must be overridden. The bundled default is explicitly labelled as a development-only value and must not be used to encrypt any data you care about, since it lives in source control.

Overridable variables: `APP_DB_ENCRYPTION_KEY`, `BOOTSTRAP_ADMIN_TOKEN`, `ENABLE_DEMO_SEED`, `CORS_ALLOWED_ORIGINS`, `CSRF_REQUIRE_ORIGIN_CHECK`, `VITE_API_BASE_URL`, `VITE_API_PORT`, `VITE_API_TIMEOUT_MS`.

Services and ports:

- Web UI: `http://localhost:5173`
- API: `http://localhost:3000`
- PostgreSQL: `localhost:5432`
- Redis: `localhost:6379`

## Verification

For an explicit end-to-end verification workflow (API smoke, UI acceptance flow, role matrix, curl examples), see [`SMOKE_VERIFICATION.md`](./SMOKE_VERIFICATION.md).

Quick smoke:

```bash
curl -sS http://localhost:3000/health
curl -sS http://localhost:3000/config/public
```

Expected: both endpoints return HTTP 200 JSON within 2 seconds of stack readiness.

## Documentation Authority

- Authoritative documentation lives in the workspace root `docs/` directory.
- API contract: `docs/api-spec.md`
- Architecture/design reference: `docs/design.md`
- Verification workflow: `SMOKE_VERIFICATION.md`

## Testing

Tests run in Docker-contained services. Use the repo-root script:

```bash
./run_tests.sh
```

Asset serving configuration:

- Static asset URL prefix: `ASSET_PUBLIC_PREFIX` (default `/local-assets`)
- Asset storage root: `ASSET_STORAGE_ROOT` (default `/app/data/assets`)
- Cache policy: `ASSET_CACHE_SECONDS` (default `300`)

Session and web security configuration:

- Allowed CORS origins (LAN UI allowlist): `CORS_ALLOWED_ORIGINS` (comma-separated)
- Origin validation on state-changing routes: `CSRF_REQUIRE_ORIGIN_CHECK` (default `true`)
- Session cookie HTTPS hardening:
  - `SESSION_COOKIE_SECURE`
  - `SESSION_COOKIE_SAMESITE`
- Fastify request body size limit (bytes): `REQUEST_BODY_LIMIT_BYTES` (default `67108864`, i.e. 64 MB)
- One-time first-admin bootstrap token: `BOOTSTRAP_ADMIN_TOKEN` (required to enable first admin setup endpoint)

Frontend API connectivity configuration:

- `VITE_API_BASE_URL`
  - Leave empty to auto-resolve to `http(s)://<current-ui-host>:<VITE_API_PORT>`.
  - Set explicitly only when API is on a different host.
- `VITE_API_PORT` (default `3000`)
- `VITE_API_TIMEOUT_MS` (default `10000`)

LAN deployment example (API + web on server `192.168.1.50`):

- `VITE_API_BASE_URL=`
- `VITE_API_PORT=3000`
- `CORS_ALLOWED_ORIGINS=http://192.168.1.50:5173`
- `CSRF_REQUIRE_ORIGIN_CHECK=true`

If multiple UI origins are used, list all in `CORS_ALLOWED_ORIGINS` as comma-separated values.

Asset management and publishing APIs:

- Upload + SHA-256 dedupe: `POST /assets/upload-metadata`
- List visible assets (owner or facilities admin): `GET /assets/my/list`
- Asset metadata + derivative URLs: `GET /assets/:id`
- Processing job telemetry: `GET /assets/:id/jobs`
- Publish after processing/rights checks: `POST /assets/:id/publish`

The API startup sequence waits for DB, runs SQL migrations, and seeds base roles/policies.

Demo data behavior:

- Default compose profile: demo users/data are not seeded (`ENABLE_DEMO_SEED=false`)
- Development/demo profile: set `ENABLE_DEMO_SEED=true` explicitly

## Demo credentials (role matrix)

Demo credentials are intentionally kept out of source-controlled README operational text. The full role-matrix (including `participant`, `staff`, `reviewer`, `security_officer`, `facilities_admin`, `moderator`, and `advisor`/`staff+reviewer`) is listed in [`SMOKE_VERIFICATION.md`](./SMOKE_VERIFICATION.md) under "Demo credentials (development/demo only)".

Summary of seeded accounts when `ENABLE_DEMO_SEED=true`:

| Username       | Roles                        |
| -------------- | ---------------------------- |
| `admin`        | facilities_admin, staff      |
| `participant1` | participant                  |
| `participant2` | participant                  |
| `staff1`       | staff, reviewer              |
| `reviewer1`    | reviewer                     |
| `security1`    | security_officer             |
| `facilities1` | facilities_admin             |
| `moderator1`   | moderator                    |
| `advisor1`     | staff, reviewer              |

Passwords are not logged by the seed process and are not repeated here - see `SMOKE_VERIFICATION.md`.

## Implemented foundations

- Server-side session auth in PostgreSQL with cookie session IDs
- Account lockout after 5 failed attempts for 15 minutes
- Argon2id password hashing with rehash-on-login version upgrade
- Role taxonomy and RBAC guards
- Registration eligibility endpoint and advisor-gated lifecycle
- Team create/invite/accept flow
- Facilities CSV import jobs with row-level validation errors
- Entry control ledger with embedded override fields
- Traceable security exception query endpoints
- Community sensitive-term filtering and API-layer rate limiting
- Report threshold routing to moderation queue
- Incremental PostgreSQL FTS updates via triggers into `search_documents`
- Search synonym expansion, dictionary-based spelling suggestions, and daily trending recomputation
- Asset processing pipeline with compression and generated derivatives (256px/1024px)
- Assets tab in UI for upload, inspect, and local publish workflow
- Facilities-admin management endpoints/UI for synonyms, dictionary terms, and sensitive moderation terms
- Facilities UI reorganized: core room operations remain in `Facilities`; search-term management moved to dedicated `Search Terms` tab
- Security check-in rejects expired sessions and enforces configurable early check-in window
- Individual and team registration flows with advisor-gated completion lifecycle
- Self-service sign-up with admin approval and mandatory role assignment before account activation
- Separate worker service for async job handling
- Role-aware complete web UI for dashboard, registration, facilities, security, community, and moderation workflows

## Notes

- Docker daemon must be running before `docker-compose up`.
- Do not deploy with demo users enabled; use `ENABLE_DEMO_SEED=false` and configure a non-default `APP_DB_ENCRYPTION_KEY`.

## Pending Requests Troubleshooting

If browser DevTools shows API calls stuck in `Pending`:

1. Confirm frontend resolved API target is reachable from the client device (not `localhost` on remote clients).
2. Ensure `CORS_ALLOWED_ORIGINS` includes the exact web origin (scheme + host + port).
3. Keep `CSRF_REQUIRE_ORIGIN_CHECK=true` and verify origin/referer headers match allowlist.
4. Verify request timeout behavior by temporarily setting `VITE_API_TIMEOUT_MS=3000`; unreachable API should fail fast with `API_TIMEOUT`.

## Account Signup and Approval

- First facilities-admin bootstrap (non-demo profile):
  - Set `BOOTSTRAP_ADMIN_TOKEN` in the environment (shell export or CI secret). Leave unset to disable the bootstrap endpoint.
  - Call `POST /auth/bootstrap/first-facilities-admin` with header `x-bootstrap-token: <token>` and standard signup payload (`username`, `displayName`, `mobile`, `password`, `confirmPassword`).
  - Endpoint is one-time and is disabled automatically once any `facilities_admin` role assignment exists.
- Public signup endpoint: `POST /auth/signup`
  - Creates account in `pending` status.
  - Password minimum 12 characters and confirmation required.
- Login restrictions:
  - `pending` accounts return `ACCOUNT_PENDING_APPROVAL`.
  - `rejected` accounts return `ACCOUNT_REJECTED`.
  - `disabled` accounts return `ACCOUNT_DISABLED`.
- Facilities admin approval workflow:
  - `GET /auth/admin/pending-users`
  - `POST /auth/admin/pending-users/:id/approve` with `roles` array
  - `POST /auth/admin/pending-users/:id/reject` with `reason`
- Approval requires at least one assigned role to prevent active-but-unusable accounts.
- In the web app, account approvals are shown in a dedicated `Accounts` tab (facilities admin only).

## Registration Flow Updates

- Individual registration remains available via `POST /registration/register`.
- Team registration is available via `POST /registration/team-register`.
- Eligibility endpoint now supports mode-aware checks: `POST /registration/eligibility-check` with:
  - `targetType`: `individual` or `team`
  - `sessionId`: required
  - `teamId`: required for team mode
  - `advisorId`: optional
- My registrations endpoint (`GET /registration/my`) now returns both individual and team records with `registration_type`.

Facilities class/session lifecycle:

- Create class: `POST /facilities/classes`
- Update class: `PUT /facilities/classes/:id`
- Delete class: `DELETE /facilities/classes/:id`
- Create session: `POST /facilities/sessions`
- Update session: `PUT /facilities/sessions/:id`
- Delete session: `DELETE /facilities/sessions/:id`

Team invitation directory lookup (security-hardened):

- `GET /registration/directory?teamId=<teamId>&query=<text>`
  - requires authenticated team membership for the provided `teamId`
  - rejects empty/short queries (`min length: 2`)
  - scope restricted to active participant accounts only
  - invite-typeahead only (max 15 results)
  - returns minimal fields: `id`, `display_name`
  - includes per-user throttling (20 lookups/minute) plus unique-query anti-enumeration guard

Team invite management:

- `POST /registration/teams/:teamId/invite`
- `GET /registration/teams/:teamId/invites`
- `DELETE /registration/teams/:teamId/invites/:inviteId` (marks invite as cancelled)

Advisor workflow:

- Individual approvals: `POST /registration/advisor-bindings/:id/approve|reject`
- Team approvals: `POST /registration/team-advisor-bindings/:id/approve|reject`
- Team advisor binding request after initial submit: `POST /registration/team-advisor-bindings/request`
- Pending queue endpoint (`GET /registration/advisor-bindings/pending`) returns both with `binding_type`.

## Migration Notes

- New migration: `apps/backend/migrations/005_team_registration_flow.sql`
  - Adds `team_registrations` and `team_advisor_bind_requests`
  - Preserves backward compatibility for existing individual registration records
  - No destructive schema changes are required
- New migration: `apps/backend/migrations/006_user_signup_approval.sql`
  - Adds account lifecycle fields to `users`: `account_status`, `approved_by`, `approved_at`, `rejection_reason`, `password_set_at`
  - Adds account status constraint and indexes for pending queue operations
  - Existing users remain active by default

## Known Limitations

- Team registration status currently applies at team level (not per-member approval overrides).
- Eligibility responses use reason codes; UI maps these to user-facing messages.
- Username uniqueness is enforced; mobile uniqueness is not globally enforced. Security mobile lookup returns `IDENTIFIER_AMBIGUOUS` when multiple users share a number and includes candidate details for operator-safe selection or badge fallback.
- Security officers can finalize mobile disambiguation with `POST /security/lookup-identifier/resolve` using selected `userId` + `mobile`.
- Moderation queue previews depend on source content still being present in local tables.

## Facilities Access Notes

- Room change history endpoint `GET /facilities/rooms/:id/history` is restricted to privileged roles (`facilities_admin`, `reviewer`).
- Room create/update now use the same capacity validation semantics as CSV import and return field-level validation payloads on failure (`error: VALIDATION_FAILED`, `fields: [...]`).
