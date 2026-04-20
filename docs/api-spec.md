# Continuum Learning Center API Specification

## Overview

- Runtime: Fastify (Node.js)
- Default bind: `0.0.0.0:${PORT}` with `PORT` defaulting to `3000`
- Base URL assumption: `http://127.0.0.1:3000`
- API path style: all endpoints are root-relative (no global `/api` prefix)
- Main route modules:
	- `/auth`
	- `/registration`
	- `/security`
	- `/community`
	- `/facilities`
	- `/search`
	- `/assets`

## Global Authentication and Session Model

- Authentication mechanism: server-side session with cookie
- Session cookie name: `continuum_sid` by default (`SESSION_COOKIE_NAME` configurable)
- Cookie set on login and read on authenticated routes
- Session invalidation happens on logout, logout-all, lockout, blacklist, expiry, disabled/rejected/pending account status
- Role-based authorization: routes use role checks through `requireRoles([...])`

## Request Header Profiles

Use these profile names in endpoint tables.

- `H_PUBLIC_JSON`
	- `Accept: application/json`
- `H_AUTH_JSON`
	- `Accept: application/json`
	- `Cookie: continuum_sid=<session-id>`
- `H_PUBLIC_WRITE_JSON`
	- `Content-Type: application/json`
	- `Origin` or `Referer` required when CSRF origin check is enabled
- `H_AUTH_WRITE_JSON`
	- `Content-Type: application/json`
	- `Accept: application/json`
	- `Cookie: continuum_sid=<session-id>`
	- `Origin` or `Referer` required when CSRF origin check is enabled

Notes:

- CSRF origin policy is enforced for state-changing methods (`POST`, `PUT`, `DELETE`, etc.) except static asset URLs under the configured asset prefix.
- CORS allows credentials.

## Common Error Response Format

Most handlers return:

```json
{
	"error": "ERROR_CODE"
}
```

Optional extra fields used by some endpoints:

- `message` (human-readable detail)
- `reasonCode` (machine-readable sub-reason)
- `terms` (array of matched sensitive terms)
- `fields` (validation detail objects)

## Pagination and List Format

- List responses are generally:

```json
{
	"items": []
}
```

- Offset pagination is explicitly supported on:
	- `GET /security/exceptions` (`limit`, `offset`)
	- `GET /security/overrides` (`limit`, `offset`)
- Other list endpoints use fixed internal limits or return all matching records.

## Rate Limiting and Security Middleware

- Origin/CSRF validation on state-changing methods:
	- errors: `CSRF_ORIGIN_REQUIRED`, `ORIGIN_NOT_ALLOWED` (HTTP 403)
- Community rate limits (Redis-backed):
	- `POST /community/comments`: max 6/min (`RATE_LIMITED`, reason `MAX_6_COMMENTS_PER_MINUTE`)
	- `POST /community/likes`: max 30/min (`RATE_LIMITED`, reason `MAX_30_LIKES_PER_MINUTE`)
- Registration directory lookup rate limit:
	- `GET /registration/directory`: max 20/min per user (`RATE_LIMITED`)
	- Broad unique-query scan guard: `DIRECTORY_ENUMERATION_GUARD` (HTTP 429)
- Security check-in anti-passback:
	- repeat check-in within 10 minutes without override blocked (`ANTI_PASSBACK_BLOCKED`)

---

## Core Endpoints

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | `/health` | Service health probe. | None | `H_PUBLIC_JSON` | None | None | None | `{ "ok": true }` | Default framework/server errors | `200` |
| GET | `/config/public` | Public runtime config for assets. | None | `H_PUBLIC_JSON` | None | None | None | `{ "assetPublicPrefix": string, "assetCacheSeconds": number, "hasAssetRoot": boolean }` | Default framework/server errors | `200` |
| GET | `/<assetPublicPrefix>/*` | Static asset file serving from asset storage root (default `/local-assets/...`). | None | Browser default | None | Wildcard file path | None | File bytes with cache headers | `404` when file missing | `200`, `404` |

## Auth Module (`/auth`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| POST | `/auth/signup` | Create pending user account. | None | `H_PUBLIC_WRITE_JSON` | None | None | `{ "username": string, "displayName": string, "mobile": string, "password": string(min 12), "confirmPassword": string }` | `{ "ok": true, "status": "pending_approval" }` | `MISSING_FIELDS`, `PASSWORD_TOO_SHORT`, `PASSWORD_CONFIRM_MISMATCH`, `USERNAME_ALREADY_EXISTS` | `202`, `400`, `409` |
| POST | `/auth/bootstrap/first-facilities-admin` | One-time bootstrap for initial facilities admin account. | None + `x-bootstrap-token` | `H_PUBLIC_WRITE_JSON` | None | None | `{ "username": string, "displayName": string, "mobile": string, "password": string(min 12), "confirmPassword": string }` | `{ "ok": true, "userId": uuid, "role": "facilities_admin" }` | `BOOTSTRAP_DISABLED`, `BOOTSTRAP_TOKEN_INVALID`, `BOOTSTRAP_RATE_LIMITED`, `BOOTSTRAP_ALREADY_COMPLETED`, `USERNAME_ALREADY_EXISTS` | `201`, `403`, `409`, `429`, `503` |
| POST | `/auth/login` | Authenticate user and set session cookie. | None | `H_PUBLIC_WRITE_JSON` | None | None | `{ "username": string, "password": string(min 12) }` | `{ "ok": true }` + `Set-Cookie` | `INVALID_CREDENTIALS`, `ACCOUNT_PENDING_APPROVAL`, `ACCOUNT_REJECTED`, `ACCOUNT_DISABLED`, `ACCOUNT_LOCKED_OR_BLOCKED`, `ACCOUNT_LOCKED_15_MIN` | `200`, `400`, `401`, `403`, `423` |
| POST | `/auth/logout` | Revoke current session and clear cookie. | Session | `H_AUTH_WRITE_JSON` | None | None | None | `{ "ok": true }` | `UNAUTHENTICATED`, `INVALID_SESSION`, `SESSION_EXPIRED_OR_REVOKED` | `200`, `401` |
| POST | `/auth/logout-all` | Revoke all sessions for current user and clear cookie. | Session | `H_AUTH_WRITE_JSON` | None | None | None | `{ "ok": true }` | Same auth errors as above | `200`, `401` |
| GET | `/auth/me` | Current user profile summary and roles. | Session | `H_AUTH_JSON` | None | None | None | `{ "id": uuid, "username": string, "displayName": string, "mobileMasked": "string or null", "roles": string[] }` | Same auth errors | `200`, `401` |
| GET | `/auth/sessions` | List active (not revoked) sessions for current user. | Session | `H_AUTH_JSON` | None | None | None | `{ "sessions": [{ "id": uuid, "created_at": ts, "last_seen_at": ts, "idle_expires_at": ts, "absolute_expires_at": ts }] }` | Same auth errors | `200`, `401` |
| GET | `/auth/users/:id/sessions` | Admin list of all sessions for target user. | Session + `facilities_admin` | `H_AUTH_JSON` | None | `id` (user uuid) | None | `{ "sessions": [{ "id": uuid, "user_id": uuid, "created_at": ts, "last_seen_at": ts, "idle_expires_at": ts, "absolute_expires_at": ts, "revoked_at": "timestamp or null" }] }` | Auth errors, `FORBIDDEN` | `200`, `401`, `403` |
| DELETE | `/auth/sessions/:id` | Revoke one session (owner or facilities admin). | Session | `H_AUTH_WRITE_JSON` | None | `id` (session uuid) | None | `{ "ok": true }` | `SESSION_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| GET | `/auth/admin/pending-users` | List pending user approvals. | Session + `facilities_admin` | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "username": string, "display_name": string, "mobile_masked": string, "created_at": ts, "account_status": "pending" }] }` | Auth errors, `FORBIDDEN` | `200`, `401`, `403` |
| POST | `/auth/admin/pending-users/:id/approve` | Approve pending user and assign roles. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (user uuid) | `{ "roles": string[] }` (non-empty) | `{ "ok": true }` | `ROLE_REQUIRED`, `USER_NOT_FOUND`, `ACCOUNT_NOT_PENDING`, `INVALID_ROLE_SET`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| POST | `/auth/admin/pending-users/:id/reject` | Reject pending user with reason. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (user uuid) | `{ "reason": string }` (required non-empty) | `{ "ok": true }` | `REJECTION_REASON_REQUIRED`, `USER_NOT_FOUND`, `ACCOUNT_NOT_PENDING`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |

## Registration Module (`/registration`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | `/registration/catalog` | Searchable session catalog with confirmed counts. | Session | `H_AUTH_JSON` | `query?: string` | None | None | `{ "items": [{ "id": uuid, "class_id": uuid, "room_id": "uuid or null", "starts_at": ts, "ends_at": ts, "seat_quota": number, "class_code": string, "class_title": string, "description": "string or null", "building_code": string, "registration_open_at": ts, "registration_close_at": ts, "floor_code": "string or null", "room_code": "string or null", "capacity": "number or null", "confirmed_count": number }] }` | Auth errors | `200`, `401` |
| GET | `/registration/my` | Current user individual and team registrations merged. | Session | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "registration_type": "individual or team", "team_id": "uuid or null", "team_name": "string or null", "status": string, "created_at": ts, "session_id": uuid, "starts_at": ts, "ends_at": ts, "class_code": string, "class_title": string, "building_code": string, "advisor_request_id": "uuid or null", "advisor_status": "string or null", "review_note": "string or null" }] }` | Auth errors | `200`, `401` |
| POST | `/registration/registrations/:id/cancel` | Cancel own individual registration. | Session | `H_AUTH_WRITE_JSON` | None | `id` (registration uuid) | None | `{ "ok": true }` | `REGISTRATION_NOT_FOUND`, `FORBIDDEN`, `REGISTRATION_NOT_CANCELLABLE`, auth errors | `200`, `401`, `403`, `404`, `409` |
| POST | `/registration/team-registrations/:id/cancel` | Cancel team registration (owner/manager only). | Session | `H_AUTH_WRITE_JSON` | None | `id` (team registration uuid) | None | `{ "ok": true }` | `TEAM_REGISTRATION_NOT_FOUND`, `FORBIDDEN`, `TEAM_REGISTRATION_NOT_CANCELLABLE`, auth errors | `200`, `401`, `403`, `404`, `409` |
| GET | `/registration/directory` | Team-scoped member lookup for invite candidates (active participant accounts only). | Session | `H_AUTH_JSON` | `query: string (min 2)`, `teamId: uuid` | None | None | `{ "items": [{ "id": uuid, "display_name": string }] }` | `TEAM_ID_REQUIRED`, `QUERY_TOO_SHORT`, `FORBIDDEN`, `RATE_LIMITED`, `DIRECTORY_ENUMERATION_GUARD`, auth errors | `200`, `400`, `401`, `403`, `429` |
| GET | `/registration/teams/my` | Teams where current user is a member. | Session | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "name": string, "role": "owner/manager/member", "created_at": ts }] }` | Auth errors | `200`, `401` |
| GET | `/registration/team-invites/my` | Incoming invites for current user. | Session | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "team_id": uuid, "status": string, "created_at": ts, "team_name": string, "invited_by_name": string }] }` | Auth errors | `200`, `401` |
| POST | `/registration/teams` | Create team and add creator as owner. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "name": string }` | `{ "team": team_object }` | `TEAM_NAME_REQUIRED`, auth errors | `200`, `400`, `401` |
| POST | `/registration/teams/:teamId/invite` | Invite user to team (owner/manager). | Session | `H_AUTH_WRITE_JSON` | None | `teamId` (uuid) | `{ "invitedUserId": uuid }` | `{ "invite": invite_object }` | `INVITED_USER_REQUIRED`, `FORBIDDEN`, auth errors | `200`, `400`, `401`, `403` |
| GET | `/registration/teams/:teamId/invites` | List invites for team (member-only). | Session | `H_AUTH_JSON` | None | `teamId` (uuid) | None | `{ "items": [{ "id": uuid, "team_id": uuid, "invited_user_id": uuid, "status": string, "created_at": ts, "invited_display_name": string }] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| DELETE | `/registration/teams/:teamId/invites/:inviteId` | Cancel invite (owner/manager). | Session | `H_AUTH_WRITE_JSON` | None | `teamId` (uuid), `inviteId` (uuid) | None | `{ "ok": true }` | `FORBIDDEN`, `INVITE_NOT_FOUND`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/registration/teams/invites/:inviteId/accept` | Accept own pending invite. | Session | `H_AUTH_WRITE_JSON` | None | `inviteId` (uuid) | None | `{ "ok": true }` | `FORBIDDEN`, `INVITE_NOT_FOUND`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/registration/eligibility-check` | Evaluate individual/team registration eligibility and reason codes. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "sessionId": uuid, "targetType"?: "individual or team", "teamId"?: uuid, "advisorId"?: uuid }` | `{ "eligible": boolean, "reasonCodes": string[] }` | Auth errors | `200`, `401` |
| POST | `/registration/register` | Create individual registration in `pending_advisor`; optional advisor bind request. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "sessionId": uuid, "advisorId"?: uuid }` | `{ "registration": { "id": uuid, "status": "pending_advisor" } }` | Eligibility payload with reason codes, auth errors | `200`, `400`, `401`, `403`, `404`, `409` |
| POST | `/registration/team-register` | Create team registration in `pending_advisor`; optional team advisor bind request. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "teamId": uuid, "sessionId": uuid, "advisorId"?: uuid }` | `{ "registration": { "id": uuid, "status": "pending_advisor" } }` | Eligibility payload, `TEAM_DUPLICATE_REGISTRATION`, auth errors | `200`, `400`, `401`, `403`, `404`, `409` |
| POST | `/registration/team-advisor-bindings/request` | Request advisor binding for team registration. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "teamRegistrationId": uuid, "advisorId": uuid }` | `{ "request": team_advisor_bind_request_object }` | `MISSING_FIELDS`, `ADVISOR_ROLE_REQUIRED`, `TEAM_REGISTRATION_NOT_FOUND`, `TEAM_NOT_FOUND`, `TEAM_UNAUTHORIZED_ACTOR`, auth errors | `200`, `400`, `401`, `403`, `404` |
| POST | `/registration/advisor-bindings/request` | Request advisor binding for own individual registration. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "registrationId": uuid, "advisorId": uuid }` | `{ "request": advisor_bind_request_object }` | `MISSING_FIELDS`, `REGISTRATION_NOT_FOUND`, `FORBIDDEN`, `ADVISOR_ROLE_REQUIRED`, auth errors | `200`, `400`, `401`, `403`, `404` |
| GET | `/registration/advisor-bindings/pending` | List pending advisor bind requests assigned to current advisor (`staff`/`reviewer`). | Session + role | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "binding_type": "individual or team", "registration_id": "uuid or null", "team_registration_id": "uuid or null", "advisor_id": uuid, "requester_id": uuid, "status": "pending", "review_note": "string or null", "reviewed_at": "timestamp or null", "created_at": ts, "requester_name": string }] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/registration/advisor-bindings/:id/approve` | Advisor approves pending individual bind and confirms registration. | Session + role | `H_AUTH_WRITE_JSON` | None | `id` (binding uuid) | None | `{ "ok": true }` | `BINDING_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/registration/advisor-bindings/:id/reject` | Advisor rejects pending individual bind and rejects registration. | Session + role | `H_AUTH_WRITE_JSON` | None | `id` (binding uuid) | `{ "reason"?: string }` | `{ "ok": true }` | `BINDING_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/registration/team-advisor-bindings/:id/approve` | Advisor approves pending team bind and confirms team registration. | Session + role | `H_AUTH_WRITE_JSON` | None | `id` (binding uuid) | None | `{ "ok": true }` | `BINDING_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/registration/team-advisor-bindings/:id/reject` | Advisor rejects pending team bind and rejects team registration. | Session + role | `H_AUTH_WRITE_JSON` | None | `id` (binding uuid) | `{ "reason"?: string }` | `{ "ok": true }` | `BINDING_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |

## Security Module (`/security`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| POST | `/security/lookup-identifier` | Lookup user by badge or exact mobile number (masked mobile in response). | Session + `security_officer` | `H_AUTH_WRITE_JSON` | None | None | `{ "badgeCode"?: string\|null, "mobile"?: string\|null }` (exactly one required) | Success: `{ "user": { "id": uuid, "username": string, "display_name": string, "mobile_masked": string, "badge_code": string\|null } }`; ambiguous mobile: `{ "error": "IDENTIFIER_AMBIGUOUS", "resolution": "USE_BADGE_CODE_OR_SELECT_CANDIDATE", "candidates": [...] }` | `IDENTIFIER_REQUIRED`, `IDENTIFIER_NOT_FOUND`, `IDENTIFIER_AMBIGUOUS`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| POST | `/security/lookup-identifier/resolve` | Resolve a selected candidate from ambiguous mobile lookup. | Session + `security_officer` | `H_AUTH_WRITE_JSON` | None | None | `{ "mobile": string, "userId": uuid }` | `{ "user": { "id": uuid, "username": string, "display_name": string, "mobile_masked": string, "badge_code": string\|null } }` | `IDENTIFIER_RESOLUTION_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404` |
| GET | `/security/eligible-sessions/:userId` | Confirmed sessions for a user, used by security workflows. | Session + `security_officer` | `H_AUTH_JSON` | None | `userId` (uuid) | None | `{ "items": [{ "registration_id": uuid, "status": "confirmed", "session_id": uuid, "starts_at": ts, "ends_at": ts, "title": string, "code": string, "building_code": string, "room_code": "string or null" }] }` | Auth/forbidden errors | `200`, `401`, `403` |
| GET | `/security/active-ledger` | Current open check-ins (`checkout_at IS NULL`). | Session + `security_officer` | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "id": uuid, "user_id": uuid, "display_name": string, "session_id": uuid, "class_title": string, "building_code": string, "checkin_at": ts }] }` | Auth/forbidden errors | `200`, `401`, `403` |
| POST | `/security/check-in` | Record check-in with time-window, registration and anti-passback validation. | Session + `security_officer` | `H_AUTH_WRITE_JSON` | None | None | `{ "userId": uuid, "sessionId": uuid, "buildingCode": non-empty-non-whitespace string, "overrideReason"?: string\|null }` | `{ "ledger": ledger_object, "crossLocation": boolean }` | `USER_NOT_FOUND`, `USER_BLACKLISTED`, `REGISTRATION_NOT_VALID`, `EARLY_CHECKIN_NOT_ALLOWED`, `SESSION_TIME_EXPIRED`, `INVALID_SESSION_TIME`, `ANTI_PASSBACK_BLOCKED`, `OVERRIDE_REASON_TOO_SHORT`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| POST | `/security/check-out` | Record checkout by ledger id and optionally generate overtime exception. | Session + `security_officer` | `H_AUTH_WRITE_JSON` | None | None | `{ "ledgerId": uuid }` | `{ "ledger": ledger_object }` | `LEDGER_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404` |
| GET | `/security/exceptions` | Query security exceptions with optional filters and pagination. | Session + role (`security_officer` or `facilities_admin` or `reviewer`) | `H_AUTH_JSON` | `userId?`, `buildingCode?`, `exceptionType?`, `from?`, `to?`, `limit? (default 100)`, `offset? (default 0)` | None | None | `{ "items": entry_exception_with_ledger_context[] }` | Auth/forbidden errors | `200`, `401`, `403` |
| GET | `/security/overrides` | Query override check-ins with optional filters and pagination. | Session + role (`security_officer` or `facilities_admin` or `reviewer`) | `H_AUTH_JSON` | `userId?`, `from?`, `to?`, `limit?`, `offset?` | None | None | `{ "items": [{ "id": uuid, "user_id": uuid, "session_id": uuid, "building_code": string, "checkin_at": ts, "override_reason": string, "override_officer_id": uuid, "override_timestamp": ts, "override_type": string }] }` | Auth/forbidden errors | `200`, `401`, `403` |
| POST | `/security/ledger/:id/annotate` | Add annotation note/tags to a ledger entry through `entry_exceptions`. | Session + role (`security_officer` or `facilities_admin` or `reviewer`) | `H_AUTH_WRITE_JSON` | None | `id` (ledger uuid) | `{ "note": string(min 3), "tags"?: string[] }` | `{ "annotation": entry_exception_object }` | `NOTE_REQUIRED`, `LEDGER_NOT_FOUND`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404` |

## Community Module (`/community`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | `/community/feed` | Visible feed excluding blocked relationships; includes counts and user flags. | Session | `H_AUTH_JSON` | None | None | None | `{ "items": post_feed_item[] }` | Auth errors | `200`, `401` |
| GET | `/community/posts/:id/comments` | List post comments; moderators/reviewers may include hidden comments via query flag. | Session | `H_AUTH_JSON` | `includeHidden?="true"` | `id` (post uuid) | None | `{ "items": comment_item[] }` | Auth errors | `200`, `401` |
| POST | `/community/posts` | Create post after sensitive-term screening. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "body": string }` | `{ "post": post_object }` | `EMPTY_BODY`, `SENSITIVE_TERMS_FOUND`, auth errors | `200`, `400`, `401`, `422` |
| PUT | `/community/posts/:id` | Update post body (owner/moderator/reviewer). | Session | `H_AUTH_WRITE_JSON` | None | `id` (post uuid) | `{ "body": string }` | `{ "post": post_object }` | `EMPTY_BODY`, `POST_NOT_FOUND`, `FORBIDDEN`, `SENSITIVE_TERMS_FOUND`, auth errors | `200`, `400`, `401`, `403`, `404`, `422` |
| DELETE | `/community/posts/:id` | Soft-delete post (`status='hidden'`). | Session | `H_AUTH_WRITE_JSON` | None | `id` (post uuid) | None | `{ "ok": true }` | `POST_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/community/comments` | Create comment with rate limiting and sensitive-term screening. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "postId": uuid, "body": string }` | `{ "comment": comment_object }` | `MISSING_FIELDS`, `RATE_LIMITED`, `SENSITIVE_TERMS_FOUND`, auth errors | `200`, `400`, `401`, `422`, `429` |
| PUT | `/community/comments/:id` | Update comment body (owner/moderator/reviewer). | Session | `H_AUTH_WRITE_JSON` | None | `id` (comment uuid) | `{ "body": string }` | `{ "comment": comment_object }` | `EMPTY_BODY`, `COMMENT_NOT_FOUND`, `FORBIDDEN`, `SENSITIVE_TERMS_FOUND`, auth errors | `200`, `400`, `401`, `403`, `404`, `422` |
| DELETE | `/community/comments/:id` | Soft-delete comment (`status='hidden'`). | Session | `H_AUTH_WRITE_JSON` | None | `id` (comment uuid) | None | `{ "ok": true }` | `COMMENT_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| POST | `/community/likes` | Like a post (idempotent insert) with rate limiting. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "postId": uuid }` | `{ "ok": true }` | `MISSING_POST_ID`, `RATE_LIMITED`, auth errors | `200`, `400`, `401`, `429` |
| DELETE | `/community/likes/:postId` | Remove like for current user. | Session | `H_AUTH_WRITE_JSON` | None | `postId` (post uuid) | None | `{ "ok": true }` | Auth errors | `200`, `401` |
| POST | `/community/favorites` | Favorite a post (idempotent insert). | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "postId": uuid }` | `{ "ok": true }` | `MISSING_POST_ID`, auth errors | `200`, `400`, `401` |
| DELETE | `/community/favorites/:postId` | Remove favorite for current user. | Session | `H_AUTH_WRITE_JSON` | None | `postId` (post uuid) | None | `{ "ok": true }` | Auth errors | `200`, `401` |
| POST | `/community/block` | Block another user. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "blockedUserId": uuid }` | `{ "ok": true }` | `MISSING_BLOCKED_USER_ID`, `CANNOT_BLOCK_SELF`, auth errors | `200`, `400`, `401` |
| DELETE | `/community/block/:blockedUserId` | Unblock previously blocked user. | Session | `H_AUTH_WRITE_JSON` | None | `blockedUserId` (uuid) | None | `{ "ok": true }` | Auth errors | `200`, `401` |
| POST | `/community/reports` | Report post/comment content; auto-queue moderation case at threshold. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "targetType": "post"\|"comment", "targetId": uuid, "reason": string }` | `{ "ok": true }` | `MISSING_FIELDS`, `REPORT_TARGET_NOT_FOUND`, auth errors | `200`, `400`, `401`, `404` |
| GET | `/community/moderation/queue` | Moderation queue (`queued` or `escalated`), moderator only. | Session + `moderator` | `H_AUTH_JSON` | None | None | None | `{ "items": moderation_case_view[] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/community/moderation/:caseId/action` | Moderate case (`hidden`, `restored`, `escalated`) and write moderation action log. | Session + `moderator` | `H_AUTH_WRITE_JSON` | None | `caseId` (uuid) | `{ "action": "hidden or restored or escalated", "note"?: string }` | `{ "ok": true }` | `ACTION_REQUIRED`, `INVALID_ACTION`, `CASE_NOT_FOUND`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404` |

## Facilities Module (`/facilities`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | `/facilities/rooms` | List rooms, optional text search. | Session | `H_AUTH_JSON` | `query?: string` | None | None | `{ "items": room_object[] }` | Auth errors | `200`, `401` |
| POST | `/facilities/rooms` | Create room and history entry. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "buildingCode": string, "floorCode": string, "roomCode": string, "capacity": number>0, "equipment"?: string, "accessibilityNotes"?: string, "availabilityTags"?: string[] }` | `{ "room": room_object }` | `VALIDATION_FAILED` with `fields[]`, auth/forbidden errors | `200`, `400`, `401`, `403` |
| PUT | `/facilities/rooms/:id` | Update mutable room fields and history entry. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (room uuid) | `{ "capacity"?: number>0, "equipment"?: string, "accessibilityNotes"?: string, "availabilityTags"?: string[] }` | `{ "room": room_object }` | `VALIDATION_FAILED`, `ROOM_NOT_FOUND`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404` |
| DELETE | `/facilities/rooms/:id` | Delete room if not referenced by sessions. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (room uuid) | None | `{ "ok": true }` | `ROOM_IN_USE`, `ROOM_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404`, `409` |
| POST | `/facilities/classes` | Create class with registration window. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "code": string, "title": string, "description"?: string, "buildingCode": string, "registrationOpenAt": iso-ts, "registrationCloseAt": iso-ts }` | `{ "classItem": class_object }` | `INVALID_REGISTRATION_WINDOW`, `CLASS_CODE_CONFLICT`, auth/forbidden errors | `201`, `400`, `401`, `403`, `409` |
| PUT | `/facilities/classes/:id` | Update class metadata and registration window. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (class uuid) | `{ "code"?: string, "title"?: string, "description"?: string, "buildingCode"?: string, "registrationOpenAt"?: iso-ts, "registrationCloseAt"?: iso-ts }` | `{ "classItem": class_object }` | `INVALID_REGISTRATION_OPEN_AT`, `INVALID_REGISTRATION_CLOSE_AT`, `INVALID_REGISTRATION_WINDOW`, `CLASS_NOT_FOUND`, `CLASS_CODE_CONFLICT`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| DELETE | `/facilities/classes/:id` | Delete class only when no active pending/confirmed registrations in its sessions. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (class uuid) | None | `{ "ok": true }` | `CLASS_HAS_ACTIVE_REGISTRATIONS`, `CLASS_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404`, `409` |
| POST | `/facilities/sessions` | Create session for class. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "classId": uuid, "roomId"?: uuid\|null, "startsAt": iso-ts, "endsAt": iso-ts, "seatQuota": integer>0 }` | `{ "session": session_object }` | `INVALID_SESSION_WINDOW`, `CLASS_NOT_FOUND`, `ROOM_NOT_FOUND`, auth/forbidden errors | `201`, `400`, `401`, `403`, `404` |
| PUT | `/facilities/sessions/:id` | Update session room/time/quota with validations. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (session uuid) | `{ "roomId"?: uuid, "startsAt"?: iso-ts, "endsAt"?: iso-ts, "seatQuota"?: integer>0 }` | `{ "session": session_object }` | `INVALID_STARTS_AT`, `INVALID_ENDS_AT`, `INVALID_SEAT_QUOTA`, `SESSION_NOT_FOUND`, `INVALID_SESSION_WINDOW`, `ROOM_NOT_FOUND`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404` |
| DELETE | `/facilities/sessions/:id` | Delete session only if no active pending/confirmed registrations. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (session uuid) | None | `{ "ok": true }` | `SESSION_HAS_ACTIVE_REGISTRATIONS`, `SESSION_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404`, `409` |
| GET | `/facilities/rooms/:id/history` | Read room change history. Allowed roles: `facilities_admin`, `reviewer`. | Session + role | `H_AUTH_JSON` | None | `id` (room uuid) | None | `{ "items": [{ "id": uuid, "changed_at": ts, "changed_by": "uuid or null", "change_payload": object, "changed_by_name": "string or null" }] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| GET | `/facilities/rooms/export` | Export rooms as CSV attachment. | Session + `facilities_admin` | `H_AUTH_JSON` | None | None | None | CSV text body, `content-type: text/csv` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/facilities/rooms/import` | Import/upsert rooms from CSV text (`partial_accept` or `all_or_nothing`). | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "csvText": string, "mode"?: "partial_accept or all_or_nothing" }` | `{ "jobId": uuid, "successCount": number, "errorsCount": number }` | `CSV_TEXT_REQUIRED`, auth/forbidden errors | `200`, `400`, `401`, `403` |
| GET | `/facilities/rooms/import/:jobId` | Fetch import job status. | Session + `facilities_admin` | `H_AUTH_JSON` | None | `jobId` (uuid) | None | `{ "job": "room_import_job or null" }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| GET | `/facilities/rooms/import/:jobId/errors` | Fetch import row-level errors. | Session + `facilities_admin` | `H_AUTH_JSON` | None | `jobId` (uuid) | None | `{ "items": [{ "row_number": number, "field_name": string, "error_type": string, "message": string, "raw_value": "string or null" }] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |

## Search Module (`/search`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | `/search/query` | Full-text query with synonym expansion and spelling suggestions. Logs query usage. | Session | `H_AUTH_JSON` | `q?: string` | None | None | `{ "items": search_document_result[], "expandedTerms": string[], "spellingSuggestions": [{ "term": string, "candidates": string[] }] }` | Auth errors | `200`, `401` |
| GET | `/search/suggestions` | Top recent/frequent query suggestions. | Session | `H_AUTH_JSON` | None | None | None | `{ "items": [{ "query_text": string, "uses": number }] }` | Auth errors | `200`, `401` |
| GET | `/search/trending` | Trending keywords for date or fallback from last-day queries. | Session | `H_AUTH_JSON` | `date?: YYYY-MM-DD` | None | None | `{ "items": [{ "trend_date": date, "keyword": string, "score": number|string }] }` | Auth errors | `200`, `401` |
| GET | `/search/admin/synonyms` | List synonym pairs (admin). | Session + `facilities_admin` | `H_AUTH_JSON` | None | None | None | `{ "items": synonym_row[] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/search/admin/synonyms` | Create synonym pair. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "sourceTerm": string, "synonymTerm": string }` | `{ "item": synonym_row }` | `MISSING_FIELDS`, `INVALID_SYNONYM_PAIR`, `DUPLICATE_SYNONYM_PAIR`, auth/forbidden errors | `200`, `400`, `401`, `403`, `409` |
| PUT | `/search/admin/synonyms/:id` | Update synonym pair. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | `{ "sourceTerm": string, "synonymTerm": string }` | `{ "item": synonym_row }` | `MISSING_FIELDS`, `INVALID_SYNONYM_PAIR`, `SYNONYM_NOT_FOUND`, `DUPLICATE_SYNONYM_PAIR`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| DELETE | `/search/admin/synonyms/:id` | Delete synonym pair. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | None | `{ "ok": true }` | `SYNONYM_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404` |
| GET | `/search/admin/dictionary-terms` | List dictionary terms. | Session + `facilities_admin` | `H_AUTH_JSON` | None | None | None | `{ "items": dictionary_term_row[] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/search/admin/dictionary-terms` | Create dictionary term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "term": string }` | `{ "item": dictionary_term_row }` | `TERM_REQUIRED`, `DUPLICATE_DICTIONARY_TERM`, auth/forbidden errors | `200`, `400`, `401`, `403`, `409` |
| PUT | `/search/admin/dictionary-terms/:id` | Update dictionary term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | `{ "term": string }` | `{ "item": dictionary_term_row }` | `TERM_REQUIRED`, `DICTIONARY_TERM_NOT_FOUND`, `DUPLICATE_DICTIONARY_TERM`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| DELETE | `/search/admin/dictionary-terms/:id` | Delete dictionary term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | None | `{ "ok": true }` | `DICTIONARY_TERM_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404` |
| GET | `/search/admin/sensitive-terms` | List sensitive terms used by moderation filter. | Session + `facilities_admin` | `H_AUTH_JSON` | None | None | None | `{ "items": sensitive_term_row[] }` | `FORBIDDEN`, auth errors | `200`, `401`, `403` |
| POST | `/search/admin/sensitive-terms` | Create sensitive term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | None | `{ "term": string, "matchMode"?: "contains"\|"exact", "severity"?: "low"\|"medium"\|"high", "isActive"?: boolean }` | `{ "item": sensitive_term_row }` | `DUPLICATE_SENSITIVE_TERM`, auth/forbidden errors | `200`, `400`, `401`, `403`, `409` |
| PUT | `/search/admin/sensitive-terms/:id` | Update sensitive term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | `{ "term": string, "matchMode"?: "contains"\|"exact", "severity"?: "low"\|"medium"\|"high", "isActive"?: boolean }` | `{ "item": sensitive_term_row }` | `SENSITIVE_TERM_NOT_FOUND`, `DUPLICATE_SENSITIVE_TERM`, auth/forbidden errors | `200`, `400`, `401`, `403`, `404`, `409` |
| DELETE | `/search/admin/sensitive-terms/:id` | Delete sensitive term. | Session + `facilities_admin` | `H_AUTH_WRITE_JSON` | None | `id` (uuid) | None | `{ "ok": true }` | `SENSITIVE_TERM_NOT_FOUND`, auth/forbidden errors | `200`, `401`, `403`, `404` |

## Assets Module (`/assets`)

| Method | Path | Description | Auth | Headers | Query Params | Path Params | Request Body Schema | Success Response Schema | Error Response Schema | Status Codes |
|---|---|---|---|---|---|---|---|---|---|---|
| POST | `/assets/upload-metadata` | Upload base64 asset, deduplicate by SHA-256, enqueue processing jobs. | Session | `H_AUTH_WRITE_JSON` | None | None | `{ "fileName": string, "mimeType": string, "contentBase64": string, "copyrightNotice": string, "licenseText": string }` | Non-admin response: `{ "accepted": true }`; facilities-admin response includes asset identity and dedupe details (`assetId`, `deduplicated`, `originalUrl`, optional `jobs`) | `MISSING_REQUIRED_FIELDS`, auth errors | `200`, `400`, `401` |
| GET | `/assets/:id` | Get asset metadata and derivatives (owner or facilities admin). | Session | `H_AUTH_JSON` | None | `id` (asset uuid) | None | `{ "asset": asset_with_original_url, "derivatives": derivative_with_public_url[] }` | `ASSET_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| GET | `/assets/:id/jobs` | Get processing jobs for asset (owner or facilities admin). | Session | `H_AUTH_JSON` | None | `id` (asset uuid) | None | `{ "items": asset_processing_job[] }` | `ASSET_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| GET | `/assets/my/list` | List current user assets (or all assets for facilities admin). | Session | `H_AUTH_JSON` | None | None | None | `{ "items": asset_list_item_with_original_url[] }` | Auth errors | `200`, `401` |
| POST | `/assets/:id/publish` | Publish ready asset with required copyright/license metadata. | Session | `H_AUTH_WRITE_JSON` | None | `id` (asset uuid) | None | `{ "ok": true, "publishStatus": "published" }` | `ASSET_NOT_FOUND`, `FORBIDDEN`, `COPYRIGHT_LICENSE_REQUIRED`, `ASSET_NOT_READY_FOR_PUBLISH`, auth errors | `200`, `401`, `403`, `404`, `409` |
| POST | `/assets/:id/unpublish` | Set published asset back to draft. | Session | `H_AUTH_WRITE_JSON` | None | `id` (asset uuid) | None | `{ "ok": true, "publishStatus": "draft" }` | `ASSET_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |
| PUT | `/assets/:id/metadata` | Update asset metadata fields. | Session | `H_AUTH_WRITE_JSON` | None | `id` (asset uuid) | `{ "originalName"?: string, "copyrightNotice"?: string, "licenseText"?: string }` (at least one field required) | `{ "asset": { "id": uuid, "original_name": string, "copyright_notice": string, "license_text": string, "publish_status": string, "processing_status": string, "updated_at": ts } }` | `NO_METADATA_FIELDS`, `ASSET_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `400`, `401`, `403`, `404` |
| DELETE | `/assets/:id` | Delete asset record and attempt to remove stored files. | Session | `H_AUTH_WRITE_JSON` | None | `id` (asset uuid) | None | `{ "ok": true }` | `ASSET_NOT_FOUND`, `FORBIDDEN`, auth errors | `200`, `401`, `403`, `404` |

---

## Example JSON Payloads

### Signup Request

```json
{
	"username": "student.alex",
	"displayName": "Alex Student",
	"mobile": "5551239876",
	"password": "very-strong-password",
	"confirmPassword": "very-strong-password"
}
```

### Eligibility Check Response

```json
{
	"eligible": false,
	"reasonCodes": [
		"WINDOW_NOT_OPEN",
		"SEAT_QUOTA_REACHED"
	]
}
```

### Security Check-In Conflict Example

```json
{
	"error": "ANTI_PASSBACK_BLOCKED",
	"reasonCode": "CHECKIN_WITHIN_10_MINUTES"
}
```

### Search Query Response

```json
{
	"items": [
		{
			"source_type": "class",
			"source_id": "5b52057b-8868-4fbf-b84f-bf335f79ec56",
			"title": "Intro to Safety",
			"snippet": "...",
			"rank": 0.42
		}
	],
	"expandedTerms": [
		"safety",
		"secure"
	],
	"spellingSuggestions": [
		{
			"term": "saftey",
			"candidates": [
				"safety"
			]
		}
	]
}
```

### Room Import Response

```json
{
	"jobId": "e4f8d4bb-c36f-4309-b5e2-a5a7626e621d",
	"successCount": 18,
	"errorsCount": 2
}
```

### Asset Upload Response (new upload)

```json
{
	"assetId": "b5cb6b2c-2de4-47eb-9832-2f5498fcb1fc",
	"deduplicated": false,
	"jobs": [
		{
			"id": "d74abdac-a19f-4e6a-9920-8bf31d4f2826",
			"operation": "optimize"
		},
		{
			"id": "e7b778b5-b18c-44d5-a8a6-b5f8c15131c8",
			"operation": "thumb_256"
		}
	],
	"originalUrl": "/local-assets/original/abc123.png"
}
```

## Notes on Unhandled/Framework Errors

- Uncaught server errors use Fastify's default error response shape.
- Database errors not explicitly handled in a route propagate as 5xx.
