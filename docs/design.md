# Continuum Learning Center Platform - System Design

## 1. System Overview

The codebase implements an offline/LAN-friendly learning-center platform with role-aware operations across:

- Account signup, approval, login, and session management
- Individual and team class registration with advisor approval workflows
- Security check-in/check-out ledgering and exception tracking
- Community posting, moderation, and abuse/rate controls
- Facilities and room management (including CSV import/export)
- Search with PostgreSQL full-text indexing, synonyms, and suggestions
- Local asset ingestion, async processing, and publish lifecycle

At runtime, the system is split into three Node.js applications:

- `apps/web`: Svelte SPA UI
- `apps/backend`: Fastify HTTP API and static local-asset serving
- `apps/worker`: background processors for media jobs and search analytics

Data persistence is PostgreSQL. Redis is used for rate limiting and BullMQ queues.

## 2. High-Level Architecture

### Components

- **Frontend (`apps/web`)**
  - Svelte 5 SPA
  - Uses cookie-authenticated API calls with `fetch(..., { credentials: "include" })`
  - Role-aware tab navigation and views

- **Backend (`apps/backend`)**
  - Fastify server
  - Registers route modules: auth, registration, security, community, facilities, search, assets
  - Server-side session validation and role checks on each protected route
  - Serves asset files from mounted local storage via `@fastify/static`

- **Worker (`apps/worker`)**
  - BullMQ workers for asset processing (`asset-processing`) and analytics (`analytics`)
  - Uses `sharp` and `ffmpeg` for derivative generation/transcoding
  - Periodically recomputes search suggestions and daily trending keywords

- **PostgreSQL**
  - System of record for users, roles, sessions, classes, registrations, social, search, and assets
  - Schema managed via SQL migrations (`apps/backend/migrations`)

- **Redis**
  - Backend route-level rate limiting counters
  - BullMQ broker/state backend for asset processing jobs

- **Local file storage (`data/assets`)**
  - Original files and derived media artifacts
  - Shared volume between API and worker containers

### Interaction Diagram

```mermaid
flowchart LR
  U[Browser] -->|HTTP, cookie session| W[Web App (Vite/Svelte)]
  W -->|API requests| A[Backend API (Fastify)]
  A -->|SQL| P[(PostgreSQL)]
  A -->|rate limit + queue ops| R[(Redis)]
  A -->|enqueue asset jobs| Q[BullMQ queue: asset-processing]
  Q --> K[Worker]
  K -->|job status + derivatives metadata| P
  K -->|read/write files| S[(data/assets volume)]
  A -->|serve local assets| U
  A -->|read metadata| S
```

## 3. Project Structure

### Root

- `docker-compose.yml`
  - Defines `db`, `redis`, `api`, `worker`, `web` services, ports, env vars, and volumes
- `README.md`
  - Runtime and environment guidance
- `data/assets`
  - Host-mounted storage used by API and worker
- `docs`
  - Product/API documentation artifacts

### Backend (`apps/backend`)

- `src/start.js`
  - Startup entrypoint: wait for DB, run migrations, seed data, then start Fastify
- `src/server.js`
  - Fastify build/setup, CORS + origin policy, auth decorators, route registration
- `src/config.js`
  - Environment parsing and runtime config
- `src/db.js`
  - `pg` pool, query helper, transaction helper
- `src/migrate.js`
  - SQL migration runner with `schema_migrations` tracking
- `src/seed.js`
  - Base role/policy/demo data seeding
- `src/routes/*`
  - Domain route modules (`auth`, `registration`, `security`, `community`, `facilities`, `search`, `assets`)
- `src/utils/*` and `src/policies/*`
  - Focused utility/policy modules (RBAC, origin checks, security/session timing, search validations, assets path helpers)
- `migrations/*.sql`
  - Incremental schema evolution
- `test/*.test.js`
  - Node test suite for integration/flow coverage

### Web (`apps/web`)

- `src/main.js`
  - Svelte mount bootstrap
- `src/App.svelte`
  - App shell, auth/session bootstrap, role-aware tab/view composition
- `src/components/*.svelte`
  - Feature views and UI modules
- `src/lib/http.js`
  - API base URL resolution + request wrapper (timeouts, error normalization)
- `tests/*.spec.js`
  - Playwright tests

### Worker (`apps/worker`)

- `src/start.js`
  - Queue workers, media processing handlers, trending/suggestion recomputation scheduler

## 4. Backend Architecture

### Routing Layer

Route modules are registered in `src/server.js` with prefixes:

- `/auth`
- `/registration`
- `/security`
- `/community`
- `/facilities`
- `/search`
- `/assets`

Handlers are implemented directly in route modules; there is no separate controller class hierarchy.

### Request Lifecycle and Middleware-style Hooks

- `onRequest` hook enforces origin policy for state-changing methods when enabled
- `requireAuth` decorator:
  - Reads session cookie
  - Loads session + user + roles from DB
  - Enforces session validity (revoked/expired/locked/blacklisted/account state)
  - Sliding idle timeout update on each authenticated request
- `requireRoles(requiredRoles)` decorator composes role checks after auth

### Data Access

- Shared `query(sql, params)` helper for all route/database operations
- `withTx(callback)` helper wraps route operations requiring atomic updates
- SQL is inline in route files and utilities

### Domain Responsibilities by Route Module

- `auth.js`
  - Signup, login/logout, session listing/revocation, profile, pending user admin approvals/rejections
- `registration.js`
  - Catalog, eligibility checks, individual/team registration, invite workflows, advisor approval queues
- `security.js`
  - Identifier lookup, eligible session lookup, check-in/out, exception/override audit queries, ledger annotations
- `community.js`
  - Posts/comments/likes/favorites/blocking/reporting/moderation actions
- `facilities.js`
  - Rooms/classes/sessions CRUD, room import/export and history
- `search.js`
  - Query execution, synonym expansion, spelling suggestions, search suggestions/trending endpoints, admin term management
- `assets.js`
  - Upload metadata + dedupe, enqueue processing jobs, metadata updates, publish/unpublish, deletion

## 5. Data Layer

### Database Technology

- PostgreSQL 16 (containerized)
- Extensions used:
  - `pgcrypto` (encryption and UUID generation support)
  - `pg_trgm` (trigram similarity for search term suggestions)

### Migration Strategy

- SQL file-based incremental migrations applied by filename order
- Applied versions tracked in `schema_migrations`
- Key migration files:
  - `001_init.sql`: base schema
  - `002_seed_support.sql`: synonyms/dictionary/trending/suggestions support, indexes
  - `003_search_asset_hardening.sql`: trigram + additional indexes
  - `004_search_admin_audit_and_constraints.sql`: case-insensitive uniqueness and audit columns
  - `005_team_registration_flow.sql`: team registration + team advisor binding
  - `006_user_signup_approval.sql`: account lifecycle columns/constraints/indexes
  - `007_asset_publish_lifecycle.sql`: asset publish status lifecycle

### Main Entity Groups

- **Identity & Access**
  - `users`, `roles`, `user_roles`, `user_sessions`
- **Learning/Registration**
  - `classes`, `sessions`, `registrations`, `advisor_bind_requests`, `teams`, `team_members`, `team_invites`, `team_registrations`, `team_advisor_bind_requests`
- **Facilities/Security**
  - `rooms`, `room_change_history`, `room_import_jobs`, `room_import_errors`, `checkin_ledger`, `entry_exceptions`
- **Community/Moderation**
  - `posts`, `comments`, `likes`, `favorites`, `blocks`, `reports`, `moderation_cases`, `moderation_actions`, `sensitive_terms`, `rate_limit_policy`
- **Search**
  - `search_documents`, `search_queries`, `search_suggestions`, `dictionary_terms`, `synonyms`, `trending_keywords_daily`
- **Assets**
  - `assets`, `asset_derivatives`, `asset_processing_jobs`

### Notable Relationships

- Many-to-many role mapping through `user_roles`
- One-to-many class-to-session and user-to-registration
- Team registration model separated from individual registration model
- Asset has many derivatives and many processing job rows
- Moderation cases aggregate report thresholds and link to action history

### Search Indexing Pattern

`search_documents` acts as a consolidated FTS index table. Triggers on posts/comments/classes/rooms upsert/delete search rows using generated `tsvector` values.

## 6. Authentication and Authorization

### Authentication Model

- Cookie-based server sessions (not JWT)
- Session ID stored in `user_sessions`, cookie name configurable (`SESSION_COOKIE_NAME`)
- Session security controls:
  - Idle expiration (`SESSION_IDLE_MINUTES`)
  - Absolute expiration (`SESSION_ABSOLUTE_MINUTES`)
  - Revocation support (`logout`, `logout-all`, admin/self session deletion)

### Password Handling

- Argon2id hashes with tunable policy (`HASH_*` env vars)
- On successful login, hashes are upgraded when stored parameter version is behind configured version
- Lockout policy in auth route:
  - 5 failed attempts => locked for 15 minutes

### Account Lifecycle

- Signup creates `account_status = 'pending'`
- Facilities admin approves (must assign roles) or rejects
- Login enforces account status (`pending`, `rejected`, `disabled`, `active`)

### Authorization Model

- Role-based authorization through `requireRoles`
- Roles observed in implementation include:
  - `staff`, `participant`, `reviewer`, `security_officer`, `facilities_admin`, `moderator`
- Additional ownership checks are common (e.g., asset owner, post/comment author, team owner/manager)

## 7. Background Processing

### Asset Processing Pipeline

Producer:

- API route `POST /assets/upload-metadata` creates DB job records and enqueues BullMQ jobs to `asset-processing`

Consumer:

- Worker listens on `asset-processing`
- Job operation variants are chosen by MIME type:
  - Images: optimize + thumbnails (`256`, `1024`)
  - Video: optimized MP4 + thumbnails
  - Audio: optimized MP3
  - Other: file copy optimize fallback

Persistence and state transitions:

- Job status in `asset_processing_jobs` (`queued`, `processing`, `completed`, `failed`)
- Derivatives in `asset_derivatives`
- Aggregate asset status reconciled into `assets.processing_status` (`failed` if any failed, `ready` when all done)

### Search Analytics Background Work

- Worker recomputes search suggestions and daily trending keywords:
  - Once at startup
  - Then every 24 hours via `setInterval`
- An additional BullMQ worker is attached to queue `analytics`, though periodic recomputation currently runs directly from timer/startup logic.

## 8. Configuration and Environment

### Backend Runtime Config (`apps/backend/src/config.js`)

Key variables:

- Connectivity: `DATABASE_URL`, `REDIS_URL`
- HTTP: `PORT`, `REQUEST_BODY_LIMIT_BYTES`
- Sessions: `SESSION_COOKIE_NAME`, `SESSION_COOKIE_SECURE`, `SESSION_COOKIE_SAMESITE`, `SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_MINUTES`
- Security/Web: `CORS_ALLOWED_ORIGINS`, `CSRF_REQUIRE_ORIGIN_CHECK`, `CHECKIN_EARLY_WINDOW_MINUTES`
- Crypto/seed: `APP_DB_ENCRYPTION_KEY`, `ENABLE_DEMO_SEED`
- Assets: `ASSET_STORAGE_ROOT`, `ASSET_PUBLIC_PREFIX`, `ASSET_CACHE_SECONDS`
- Password policy: `HASH_VERSION`, `HASH_MEMORY`, `HASH_TIME_COST`, `HASH_PARALLELISM`

Important guardrail: backend startup throws if `APP_DB_ENCRYPTION_KEY` is unset/placeholder.

### Frontend Config (`apps/web/src/lib/http.js`)

- `VITE_API_BASE_URL`
- `VITE_API_PORT`
- `VITE_API_TIMEOUT_MS`

If no explicit base URL is provided, frontend constructs API URL from browser host + configured port.

### Worker Config

- `DATABASE_URL`, `REDIS_URL`, `ASSET_STORAGE_ROOT`

## 9. Deployment Architecture

### Containerized Topology (Docker Compose)

Services:

- `db` (PostgreSQL 16)
- `redis` (Redis 7)
- `api` (Node/Fastify backend)
- `worker` (Node/BullMQ + ffmpeg/sharp)
- `web` (Vite dev server for SPA)

Ports:

- Web: `5173`
- API: `3000`
- PostgreSQL: `5432`
- Redis: `6379`

Volumes:

- `db_data` for PostgreSQL persistence
- Host bind `./data/assets:/app/data/assets` shared by `api` and `worker`

Startup dependencies:

- API depends on DB and Redis
- Worker depends on DB and Redis
- Web depends on API

### Deployment Diagram

```mermaid
flowchart TB
  subgraph DockerHost
    WEB[web :5173]
    API[api :3000]
    WRK[worker]
    DB[(postgres :5432)]
    RED[(redis :6379)]
    AS[(bind volume ./data/assets)]
  end

  WEB --> API
  API --> DB
  API --> RED
  API <--> AS
  WRK --> DB
  WRK --> RED
  WRK <--> AS
```

## 10. Key Design Decisions

1. **Server-side session auth instead of stateless tokens**
- Centralized revocation and session lifecycle control (`user_sessions`), with idle sliding expiration.

2. **PostgreSQL-first architecture**
- Core data, workflow states, audit trails, and full-text search are all implemented in PostgreSQL, reducing external system complexity.

3. **Redis used for two operational concerns**
- Lightweight per-user route rate limits and BullMQ queue backend in the same infrastructure component.

4. **Asynchronous media pipeline with DB-backed job telemetry**
- Asset processing is decoupled from request/response path, while maintaining user-visible job and derivative state.

5. **Role + ownership authorization pattern**
- Coarse RBAC enforced via decorators; fine-grained checks (ownership/team management) enforced within handlers.

6. **Incremental migration-based schema evolution**
- Domain growth (team registration, signup approval, asset publishing) is introduced through additive migration files.

7. **Search relevance strategy combines FTS + lexical admin controls**
- Trigger-maintained FTS index, synonym expansion, dictionary similarity suggestions, and daily trending recomputation.

8. **Offline/LAN-oriented static asset strategy**
- Assets are stored and served from local filesystem paths through backend static routing, avoiding external object storage dependencies.
