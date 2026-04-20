# Test Coverage Audit

## Project Type Detection
- README now explicitly declares: `Project type: fullstack` at top of `repo/README.md`.
- Static structure remains consistent with fullstack:
  - `repo/apps/backend`
  - `repo/apps/web`
- **Project type: fullstack**.

## Backend Endpoint Inventory
- Total resolved endpoints: **101** (`METHOD + full PATH`, including mounted prefixes and `GET /local-assets/*`).

## API Test Mapping Table
| Endpoint | Covered | Test type | Test files | Evidence |
|---|---|---|---|---|
| DELETE /assets/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\assets\manageRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /auth/sessions/:id | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| DELETE /community/block/:blockedUserId | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /community/comments/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /community/favorites/:postId | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /community/likes/:postId | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /community/posts/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /facilities/classes/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /facilities/rooms/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\facilities\roomRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /facilities/sessions/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: mutationOperations.test.js (app.inject) |
| DELETE /registration/teams/:teamId/invites/:inviteId | yes | true no-mock HTTP | teamInviteGovernance.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: teamInviteGovernance.test.js (app.inject) |
| DELETE /search/admin/dictionary-terms/:id | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| DELETE /search/admin/sensitive-terms/:id | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| DELETE /search/admin/synonyms/:id | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| GET /assets/:id | yes | true no-mock HTTP | assetPipeline.test.js | route: repo\\apps\backend\src\routes\assets\readRoutes.js; request: assetPipeline.test.js (app.inject) |
| GET /assets/:id/jobs | yes | true no-mock HTTP | assetPipeline.test.js | route: repo\\apps\backend\src\routes\assets\readRoutes.js; request: assetPipeline.test.js (app.inject) |
| GET /assets/my/list | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\assets\readRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /auth/admin/pending-users | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\auth\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| GET /auth/me | yes | true no-mock HTTP | authCsrfIntegration.test.js, authSecurity.test.js, csrfAuthNegatives.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: authCsrfIntegration.test.js, authSecurity.test.js, csrfAuthNegatives.test.js (app.inject) |
| GET /auth/sessions | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /auth/users/:id/sessions | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /community/feed | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /community/moderation/queue | yes | true no-mock HTTP | moderationFlow.test.js | route: repo\\apps\backend\src\routes\community\moderationRoutes.js; request: moderationFlow.test.js (app.inject) |
| GET /community/posts/:id/comments | yes | true no-mock HTTP | moderationFlow.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: moderationFlow.test.js (app.inject) |
| GET /config/public | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\\backend\\src\\server.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /facilities/rooms | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\facilities\roomRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /facilities/rooms/:id/history | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\auditRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| GET /facilities/rooms/export | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\auditRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| GET /facilities/rooms/import/:jobId | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\importRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| GET /facilities/rooms/import/:jobId/errors | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\importRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| GET /health | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\\backend\\src\\server.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /local-assets/* | yes | true no-mock HTTP | assetPipeline.test.js | route: repo\\apps\\backend\\src\\server.js(assetPrefix); request: assetPipeline.test.js (app.inject) |
| GET /registration/advisor-bindings/pending | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\advisorRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| GET /registration/catalog | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\catalogRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /registration/directory | yes | HTTP with mocking | directorySecurity.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: directorySecurity.test.js (app.inject) |
| GET /registration/my | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\catalogRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /registration/team-invites/my | yes | true no-mock HTTP | directorySecurity.test.js, teamInviteGovernance.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: directorySecurity.test.js, teamInviteGovernance.test.js (app.inject) |
| GET /registration/teams/:teamId/invites | yes | true no-mock HTTP | teamInviteGovernance.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: teamInviteGovernance.test.js (app.inject) |
| GET /registration/teams/my | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| GET /search/admin/dictionary-terms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| GET /search/admin/sensitive-terms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| GET /search/admin/synonyms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js, csrfAuthNegatives.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js, csrfAuthNegatives.test.js (app.inject) |
| GET /search/query | yes | true no-mock HTTP | searchFlow.test.js | route: repo\\apps\backend\src\routes\search\queryRoutes.js; request: searchFlow.test.js (app.inject) |
| GET /search/suggestions | yes | true no-mock HTTP | searchFlow.test.js | route: repo\\apps\backend\src\routes\search\queryRoutes.js; request: searchFlow.test.js (app.inject) |
| GET /search/trending | yes | true no-mock HTTP | searchFlow.test.js | route: repo\\apps\backend\src\routes\search\queryRoutes.js; request: searchFlow.test.js (app.inject) |
| GET /security/active-ledger | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\lookupRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| GET /security/eligible-sessions/:userId | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\lookupRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| GET /security/exceptions | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\auditRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| GET /security/overrides | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\auditRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| POST /assets/:id/publish | yes | true no-mock HTTP | assetPipeline.test.js | route: repo\\apps\backend\src\routes\assets\manageRoutes.js; request: assetPipeline.test.js (app.inject) |
| POST /assets/:id/unpublish | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\assets\manageRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /assets/upload-metadata | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\assets\uploadRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /auth/admin/pending-users/:id/approve | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\auth\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /auth/admin/pending-users/:id/reject | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\auth\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /auth/bootstrap/first-facilities-admin | yes | HTTP with mocking | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\auth\publicRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /auth/login | yes | true no-mock HTTP | authCsrfIntegration.test.js, authSecurity.test.js, csrfAuthNegatives.test.js | route: repo\\apps\backend\src\routes\auth\publicRoutes.js; request: authCsrfIntegration.test.js, authSecurity.test.js, csrfAuthNegatives.test.js (app.inject) |
| POST /auth/logout | yes | true no-mock HTTP | authCsrfIntegration.test.js, csrfAuthNegatives.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: authCsrfIntegration.test.js, csrfAuthNegatives.test.js (app.inject) |
| POST /auth/logout-all | yes | true no-mock HTTP | authCsrfIntegration.test.js | route: repo\\apps\backend\src\routes\auth\sessionRoutes.js; request: authCsrfIntegration.test.js (app.inject) |
| POST /auth/signup | yes | true no-mock HTTP | authSecurity.test.js | route: repo\\apps\backend\src\routes\auth\publicRoutes.js; request: authSecurity.test.js (app.inject) |
| POST /community/block | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /community/comments | yes | HTTP with mocking | moderationFlow.test.js, mutationOperations.test.js, socialRateLimit.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: moderationFlow.test.js, mutationOperations.test.js, socialRateLimit.test.js (app.inject) |
| POST /community/favorites | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /community/likes | yes | HTTP with mocking | mutationOperations.test.js, socialRateLimit.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: mutationOperations.test.js, socialRateLimit.test.js (app.inject) |
| POST /community/moderation/:caseId/action | yes | true no-mock HTTP | moderationFlow.test.js | route: repo\\apps\backend\src\routes\community\moderationRoutes.js; request: moderationFlow.test.js (app.inject) |
| POST /community/posts | yes | true no-mock HTTP | csrfAuthNegatives.test.js, moderationFlow.test.js, mutationOperations.test.js, socialRateLimit.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: csrfAuthNegatives.test.js, moderationFlow.test.js, mutationOperations.test.js, socialRateLimit.test.js (app.inject) |
| POST /community/reports | yes | true no-mock HTTP | moderationFlow.test.js | route: repo\\apps\backend\src\routes\community\engagementRoutes.js; request: moderationFlow.test.js (app.inject) |
| POST /facilities/classes | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /facilities/rooms | yes | true no-mock HTTP | facilitiesFlow.test.js, mutationOperations.test.js | route: repo\\apps\backend\src\routes\facilities\roomRoutes.js; request: facilitiesFlow.test.js, mutationOperations.test.js (app.inject) |
| POST /facilities/rooms/import | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\importRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| POST /facilities/sessions | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /registration/advisor-bindings/:id/approve | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\advisorRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| POST /registration/advisor-bindings/:id/reject | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\advisorRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| POST /registration/advisor-bindings/request | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\bindingRequestRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| POST /registration/eligibility-check | yes | true no-mock HTTP | registrationFlow.test.js | route: repo\\apps\backend\src\routes\registration\lifecycleRoutes.js; request: registrationFlow.test.js (app.inject) |
| POST /registration/register | yes | true no-mock HTTP | advisorApprovalFlow.test.js, mutationOperations.test.js, registrationFlow.test.js, uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\lifecycleRoutes.js; request: advisorApprovalFlow.test.js, mutationOperations.test.js, registrationFlow.test.js, uncoveredEndpoints.test.js (app.inject) |
| POST /registration/registrations/:id/cancel | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\registration\lifecycleRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /registration/team-advisor-bindings/:id/approve | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\advisorRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| POST /registration/team-advisor-bindings/:id/reject | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\advisorRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| POST /registration/team-advisor-bindings/request | yes | true no-mock HTTP | advisorApprovalFlow.test.js | route: repo\\apps\backend\src\routes\registration\bindingRequestRoutes.js; request: advisorApprovalFlow.test.js (app.inject) |
| POST /registration/team-register | yes | true no-mock HTTP | advisorApprovalFlow.test.js, mutationOperations.test.js, registrationFlow.test.js, uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\lifecycleRoutes.js; request: advisorApprovalFlow.test.js, mutationOperations.test.js, registrationFlow.test.js, uncoveredEndpoints.test.js (app.inject) |
| POST /registration/team-registrations/:id/cancel | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\registration\lifecycleRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /registration/teams | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| POST /registration/teams/:teamId/invite | yes | true no-mock HTTP | directorySecurity.test.js, teamInviteGovernance.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: directorySecurity.test.js, teamInviteGovernance.test.js (app.inject) |
| POST /registration/teams/invites/:inviteId/accept | yes | true no-mock HTTP | directorySecurity.test.js, teamInviteGovernance.test.js | route: repo\\apps\backend\src\routes\registration\teamRoutes.js; request: directorySecurity.test.js, teamInviteGovernance.test.js (app.inject) |
| POST /search/admin/dictionary-terms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /search/admin/sensitive-terms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /search/admin/synonyms | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| POST /security/check-in | yes | true no-mock HTTP | checkinSecurityFlow.test.js, securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\checkinRoutes.js; request: checkinSecurityFlow.test.js, securityLookupFlow.test.js (app.inject) |
| POST /security/check-out | yes | true no-mock HTTP | checkinSecurityFlow.test.js | route: repo\\apps\backend\src\routes\security\checkinRoutes.js; request: checkinSecurityFlow.test.js (app.inject) |
| POST /security/ledger/:id/annotate | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\security\auditRoutes.js; request: mutationOperations.test.js (app.inject) |
| POST /security/lookup-identifier | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\lookupRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| POST /security/lookup-identifier/resolve | yes | true no-mock HTTP | securityLookupFlow.test.js | route: repo\\apps\backend\src\routes\security\lookupRoutes.js; request: securityLookupFlow.test.js (app.inject) |
| PUT /assets/:id/metadata | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\assets\manageRoutes.js; request: mutationOperations.test.js (app.inject) |
| PUT /community/comments/:id | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| PUT /community/posts/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\community\contentRoutes.js; request: mutationOperations.test.js (app.inject) |
| PUT /facilities/classes/:id | yes | true no-mock HTTP | mutationOperations.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: mutationOperations.test.js (app.inject) |
| PUT /facilities/rooms/:id | yes | true no-mock HTTP | facilitiesFlow.test.js | route: repo\\apps\backend\src\routes\facilities\roomRoutes.js; request: facilitiesFlow.test.js (app.inject) |
| PUT /facilities/sessions/:id | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\facilities\schedulingRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |
| PUT /search/admin/dictionary-terms/:id | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| PUT /search/admin/sensitive-terms/:id | yes | true no-mock HTTP | adminSurfaceCoverage.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: adminSurfaceCoverage.test.js (app.inject) |
| PUT /search/admin/synonyms/:id | yes | true no-mock HTTP | uncoveredEndpoints.test.js | route: repo\\apps\backend\src\routes\search\adminRoutes.js; request: uncoveredEndpoints.test.js (app.inject) |

## API Test Classification
1. **True No-Mock HTTP**
- **97 endpoints** are covered through Fastify `app.inject` against real route handlers with real DB-backed logic.
- Representative files: `authSecurity.test.js`, `authCsrfIntegration.test.js`, `registrationFlow.test.js`, `facilitiesFlow.test.js`, `securityLookupFlow.test.js`, `mutationOperations.test.js`, `assetPipeline.test.js`, `uncoveredEndpoints.test.js`.

2. **HTTP with Mocking**
- Backend test bootstrap still overrides Redis methods in `repo/apps/backend/test/helpers/integration.js` (`createRedisMock`, `app.redis.incr`, `app.redis.expire`), so Redis-dependent paths are classified as mocked:
  - `POST /auth/bootstrap/first-facilities-admin`
  - `GET /registration/directory`
  - `POST /community/comments`
  - `POST /community/likes`
- Frontend smoke tests still mock transport via `page.route("**/api/**", ...)` in `repo/apps/web/tests/smoke.spec.js`.

3. **Non-HTTP (unit/integration without HTTP)**
- Backend pure unit tests still present (`assetsUtils`, `rbacFacilities`, `searchAdmin`, `securityPolicy`, `webPolicy`).
- Frontend unit/component tests are now present with Vitest + Testing Library.

## Mock Detection
- Backend:
  - `repo/apps/backend/test/helpers/integration.js`:
    - `createRedisMock()`
    - conditional Redis override in `buildTestApp({ useRealRedis = process.env.USE_REAL_REDIS !== "false" })`
- Frontend unit tests:
  - `repo/apps/web/tests/unit/LoginView.test.js`, `repo/apps/web/tests/unit/http.test.js`: `vi.stubGlobal(...)` and fetch mocking (unit scope).
- Frontend smoke tests:
  - `repo/apps/web/tests/smoke.spec.js`: API route interception via Playwright `page.route`.

## Coverage Summary
- Total endpoints: **101**
- Endpoints with HTTP tests: **101**
- Endpoints with true no-mock HTTP tests: **97**
- HTTP coverage: **100.00%** (`101/101`)
- True API coverage: **96.04%** (`97/101`)

## Unit Test Summary
### Backend Unit Tests
- Present files:
  - `repo/apps/backend/test/assetsUtils.test.js`
  - `repo/apps/backend/test/rbacFacilities.test.js`
  - `repo/apps/backend/test/searchAdmin.test.js`
  - `repo/apps/backend/test/securityPolicy.test.js`
  - `repo/apps/backend/test/webPolicy.test.js`
- Modules covered:
  - controllers/routes: comprehensive HTTP coverage
  - services: partial direct unit coverage, broad indirect coverage
  - repositories/db-layer: integration-level coverage via DB
  - auth/guards/middleware: strong coverage
- Important backend modules still lacking direct unit-only tests:
  - `repo/apps/backend/src/services/registrationEligibilityService.js`
  - `repo/apps/backend/src/services/assetRouteService.js`
  - `repo/apps/backend/src/validation/requestValidation.js`

### Frontend Unit Tests (STRICT REQUIREMENT)
- Frontend unit test files (present):
  - `repo/apps/web/tests/unit/TabNav.test.js`
  - `repo/apps/web/tests/unit/LoginView.test.js`
  - `repo/apps/web/tests/unit/http.test.js`
  - setup: `repo/apps/web/tests/unit/setup.js`
- Frameworks/tools detected:
  - `vitest`
  - `@testing-library/svelte`
  - `@testing-library/jest-dom`
  - `jsdom`
- Evidence of real frontend component/module testing:
  - imports/renders `TabNav.svelte` and `LoginView.svelte`
  - imports/tests `src/lib/http.js`
- Important frontend modules not yet unit-tested:
  - `repo/apps/web/src/App.svelte`
  - many view components under `repo/apps/web/src/components/` (e.g., `DashboardView`, `FacilitiesView`, `SecurityView`, `ModerationView`, `AssetsView`)

**Frontend unit tests: PRESENT**

### Cross-Layer Observation
- Testing is materially more balanced now (backend API + frontend unit + frontend E2E).

## API Observability Check
- Strong overall:
  - endpoint method/path explicit in backend `app.inject` tests
  - request inputs (body/query/params) asserted in many tests
  - response content and status assertions present
- No broad observability weakness detected.

## Tests Check
- Success paths: strong coverage.
- Failure and authorization cases: strong coverage.
- Edge/concurrency: present (duplicate submissions, anti-passback, conflicts).
- Validation depth: strong in auth/facilities/search/registration/security.
- Integration boundaries: backend integration strong; frontend has both mocked smoke and live integration.
- `run_tests.sh` check:
  - Docker orchestration exists.
  - Script still performs host runtime installs (`npm ci`, `npm install`, `npx playwright install chromium`) => **FLAG** under strict Docker-contained environment policy.

## End-to-End Expectations
- Fullstack FE?BE live tests exist in `repo/apps/web/tests/live.integration.spec.js`.
- Combined with backend API tests and frontend unit tests, E2E expectations are substantially met.

## Test Coverage Score (0-100)
- **91/100**

## Score Rationale
- High: complete endpoint HTTP coverage, high true no-mock coverage, strong negative-path depth, and frontend unit-test layer added.
- Deductions: Redis-mocked execution for four rate-limited/security-sensitive paths; frontend unit breadth still partial; test-runner policy mismatch in `run_tests.sh` for strict Docker-only workflow.

## Key Gaps
- No uncovered backend endpoints remain.
- Remaining gaps:
  - Redis dependency is mocked for four endpoints, preventing fully true no-mock classification there.
  - Frontend unit tests currently cover limited modules vs full component surface.
  - `run_tests.sh` still depends on host package installs.

## Confidence & Assumptions
- Confidence: **high**.
- Assumptions:
  - Static endpoint extraction from Fastify route declarations is complete.
  - Coverage classification is based strictly on static `app.inject` evidence and visible mock overrides.

---

# README Audit

## README Location Check
- `repo/README.md`: **present**.

## Hard Gate Failures
1. **Environment rules strict-mode mismatch (Docker-contained requirement)**
- README directs `./run_tests.sh` as canonical test command.
- `run_tests.sh` includes host runtime installs (`npm ci`, fallback `npm install`, `npx playwright install chromium`), which violates strict rule: no runtime installs; everything Docker-contained.

## High Priority Issues
- Strict environment policy inconsistency between README claim (“Docker-contained”) and actual `run_tests.sh` behavior.

## Medium Priority Issues
- Verification doc mismatch: `SMOKE_VERIFICATION.md` states `/health` expected payload `{ "status": "ok" }`, but route implementation returns `{ ok: true }` (`repo/apps/backend/src/server.js`).

## Low Priority Issues
- Credential placement split between README and `SMOKE_VERIFICATION.md` increases navigation overhead, but still compliant.

## Engineering Quality Assessment
- Tech stack clarity: good.
- Architecture clarity: good.
- Startup instructions: now compliant (`docker-compose up` explicitly documented).
- Access method: compliant (URL + ports present).
- Verification method: materially improved with explicit smoke workflow and curl examples.
- Auth/demo credentials: now includes complete role matrix with passwords in `SMOKE_VERIFICATION.md`.

## README Verdict
- **PARTIAL PASS**

## README Gate Summary
- Formatting: PASS
- Startup instructions: PASS
- Access method: PASS
- Verification method: PASS
- Environment rules (strict Docker-contained): FAIL
- Demo credentials for auth + all roles: PASS

