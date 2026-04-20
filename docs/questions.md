### Advisor Binding Requirement and Completion State

Question:
The prompt says advisor confirmation is required before a registration is considered complete, but it does not clearly say whether submitting a registration without an advisor is allowed, or whether advisor binding is strictly mandatory at submit time.

My Understanding / Hypothesis:
Registrations can be submitted first, remain in a pending state, and become complete only after an advisor confirms. Advisor assignment may happen at submit time or afterward.

Solution (Codebase Implementation):
`/registration/register` and `/registration/team-register` create rows with `status = 'pending_advisor'` and optional `advisorId` (`apps/backend/src/routes/registration.js`). Advisor binding can be added later via `/registration/advisor-bindings/request` or `/registration/team-advisor-bindings/request`, and completion happens only when advisor approves (`/advisor-bindings/:id/approve`, `/team-advisor-bindings/:id/approve`) which updates registration status to `confirmed`.

### Team Invitation Governance

Question:
The prompt says participants can create teams and invite members, but does not define which team roles can send or cancel invites.

My Understanding / Hypothesis:
Only team owners/managers should manage invites; members should not.

Solution (Codebase Implementation):
Invite create/cancel require owner or manager (`isTeamOwnerOrManager`) in `/registration/teams/:teamId/invite` and `DELETE /registration/teams/:teamId/invites/:inviteId`; invite listing allows any team member (`isTeamMember`) (`apps/backend/src/routes/registration.js`).

### Directory Lookup Scope and Abuse Controls

Question:
The prompt mentions on-site directory lookup for inviting members, but does not define search constraints, result limits, or anti-abuse behavior.

My Understanding / Hypothesis:
Lookup should be team-scoped, require meaningful input, and be rate-limited.

Solution (Codebase Implementation):
`GET /registration/directory` requires `teamId`, query length >= 2, requester must be a member of that team, excludes existing team members, caps to 15 results, and rate-limits to 40 requests/minute using Redis (`apps/backend/src/routes/registration.js`).

### Seat Quota Accounting Rules

Question:
The prompt states per-session quotas (e.g., 40 seats), but does not specify whether pending registrations consume seats, and how team seats are counted.

My Understanding / Hypothesis:
Only confirmed registrations should consume seats; team seats should equal team member count.

Solution (Codebase Implementation):
Seat usage is calculated from confirmed individual registrations plus confirmed team registrations expanded by member count (`countConfirmedSeats`) in `apps/backend/src/routes/registration.js`. Pending advisor rows do not consume seats.

### Duplicate and Overlap Across Individual + Team Registrations

Question:
The prompt blocks duplicates and overlaps, but does not say whether checks must include both individual and team registrations.

My Understanding / Hypothesis:
Both individual and team registrations should be considered to prevent loopholes.

Solution (Codebase Implementation):
Eligibility checks query both `registrations` and `team_registrations` for duplicate and overlap checks (`evaluateIndividualEligibility`, `evaluateTeamEligibility`) in `apps/backend/src/routes/registration.js`.

### Registration Cancellation Policy

Question:
The prompt does not define cancellation rules (who can cancel, which states are cancellable, and what happens to advisor requests).

My Understanding / Hypothesis:
Registrant/team manager should cancel active in-flight registrations; advisor requests should be resolved accordingly.

Solution (Codebase Implementation):
Individual cancel: only registration owner can cancel via `/registration/registrations/:id/cancel`; team cancel: only owner/manager via `/registration/team-registrations/:id/cancel`. Only `pending_advisor` and `confirmed` are cancellable. Pending advisor bind requests are auto-marked `rejected` with default notes (`apps/backend/src/routes/registration.js`).

### Check-in Identifier Priority

Question:
Security check-in supports badge or mobile lookup, but prompt does not define behavior when both are provided.

My Understanding / Hypothesis:
One identifier should take precedence to avoid ambiguous matching.

Solution (Codebase Implementation):
`POST /security/lookup-identifier` prefers `badgeCode` branch when present; otherwise it searches by decrypted mobile (`apps/backend/src/routes/security.js`).

### Anti-passback Scope and Override Semantics

Question:
The prompt requires anti-passback rejection within 10 minutes unless override reason is captured, but does not clarify scope (same session/building vs any check-in).

My Understanding / Hypothesis:
A conservative interpretation is to block any second check-in for the same user within 10 minutes unless explicitly overridden.

Solution (Codebase Implementation):
`/security/check-in` reads the user’s latest check-in from `checkin_ledger` (not session/building-specific). If within 10 minutes and no `overrideReason`, it logs `anti_passback_violation` in `entry_exceptions` and returns `409 ANTI_PASSBACK_BLOCKED`. With `overrideReason`, it allows check-in and records override fields (`override_reason`, `override_officer_id`, `override_timestamp`, `override_type='anti_passback_bypass'`) (`apps/backend/src/routes/security.js`).

### Cross-location Attempt Handling

Question:
The prompt says cross-location attempts should be highlighted as exceptions, but does not explicitly say whether they should be blocked.

My Understanding / Hypothesis:
Allow entry with explicit exception logging for traceability.

Solution (Codebase Implementation):
Check-in is allowed even when `buildingCode` differs from assigned class building; a `cross_location_attempt` exception is inserted with assigned/actual building details (`apps/backend/src/routes/security.js`).

### Overtime Exception Trigger Point

Question:
The prompt says overtime (>30 minutes after scheduled end) must be logged, but does not define whether this occurs continuously, at checkout, or by batch.

My Understanding / Hypothesis:
A practical implementation is to evaluate and log at checkout time.

Solution (Codebase Implementation):
`POST /security/check-out` updates `checkout_at` and inserts `overtime_stay` into `entry_exceptions` when `now() > session_end + 30 minutes` (`apps/backend/src/routes/security.js`).

### Community Blocking Visibility Rule

Question:
The prompt says users can block others, but does not define whether blocking is one-way or mutual for feed visibility.

My Understanding / Hypothesis:
Feed should hide content if either user blocked the other to avoid interaction exposure.

Solution (Codebase Implementation):
`GET /community/feed` excludes posts when either `(current_user blocks author)` OR `(author blocks current_user)` via `NOT EXISTS` condition on `blocks` (`apps/backend/src/routes/community.js`).

### Report-to-Moderation Escalation Threshold

Question:
The prompt says reported items go to moderation at 3 unique reports in 24h, but does not define deduping behavior for repeated reports by one user.

My Understanding / Hypothesis:
Only unique reporters should count; duplicate reports by same user should not inflate counts.

Solution (Codebase Implementation):
`reports` has unique constraint `(target_type, target_id, reporter_id)`; report count uses `count(DISTINCT reporter_id)` over 24h, and a moderation case is queued at >=3 (`apps/backend/src/routes/community.js`, `apps/backend/migrations/001_init.sql`).

### Sensitive-word Matching Semantics

Question:
Prompt mentions a local sensitive-word filter, but not whether matching is exact-word, tokenized, regex, or substring.

My Understanding / Hypothesis:
For offline simplicity, case-insensitive substring matching is plausible.

Solution (Codebase Implementation):
`checkSensitiveTerms` lowercases content and flags terms where `content.includes(term)`; active terms come from `sensitive_terms.is_active = true` (`apps/backend/src/routes/community.js`).

### Search Suggestions and Daily Trending Recompute

Question:
The prompt requires suggestions from recent queries and daily trending recomputation, but does not define runtime fallback behavior if daily batch data is missing.

My Understanding / Hypothesis:
System should return precomputed daily trends when present; otherwise compute a fallback from recent query logs.

Solution (Codebase Implementation):
Search queries are logged in `search_queries`; suggestions are upserted in `search_suggestions` on each query. `GET /search/trending` first reads `trending_keywords_daily` for the date; if none exists, it computes fallback trends from the last day of `search_queries` on demand (`apps/backend/src/routes/search.js`).

### Asset Publishing Preconditions and Lifecycle

Question:
Prompt says copyright/licensing required before publishing and local processing should run; it does not fully define publish/unpublish transitions or ownership enforcement.

My Understanding / Hypothesis:
Only owner/admin can manage assets; publish only when processing is ready and legal metadata exists; unpublish should return to draft.

Solution (Codebase Implementation):
Upload enqueues processing jobs and sets `processing_status='queued'`, `publish_status='draft'`; dedupe is SHA-256 based. Publish endpoint checks ownership/admin, requires copyright+license, requires `processing_status='ready'`, then sets `publish_status='published'` with publisher metadata. Unpublish sets status back to `draft`. Metadata update and delete also enforce owner/admin (`apps/backend/src/routes/assets.js`, `apps/backend/migrations/007_asset_publish_lifecycle.sql`).

### Encryption Key and Encrypted-at-rest Enforcement

Question:
Prompt says sensitive fields are encrypted at rest with server-stored DB keys, but does not state startup behavior when key is missing or placeholder.

My Understanding / Hypothesis:
Service should fail fast if encryption key is not explicitly configured.

Solution (Codebase Implementation):
`config.js` throws on startup when `APP_DB_ENCRYPTION_KEY` is missing or equals placeholder `continuum-local-key`. Mobile values are stored with `pgp_sym_encrypt` and decrypted/masked for UI responses (`apps/backend/src/config.js`, `apps/backend/src/routes/auth.js`, `apps/backend/src/routes/security.js`).
