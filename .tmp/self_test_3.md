# Delivery Acceptance and Project Architecture Audit (Static-Only, Iteration 3)

Date: 2026-04-06

## 1. Verdict
- Overall conclusion: Partial Pass

## 2. Scope and Static Verification Boundary
- Reviewed:
  - Documentation and config: repo/README.md, repo/SMOKE_VERIFICATION.md, repo/docker-compose.yml, repo/.env, repo/.env.example, repo/.gitignore
  - API/security/architecture: repo/apps/backend/src/**, repo/apps/backend/migrations/**
  - Frontend structure and request wiring: repo/apps/web/src/**
  - Tests and test config: repo/apps/backend/test/**, repo/apps/web/tests/**, repo/apps/web/playwright.config.js, repo/apps/backend/package.json, repo/apps/web/package.json
  - Parallel documentation trees present in workspace: docs/** and repo/docs/**
- Not reviewed:
  - External infrastructure behavior and real environment deployment outcomes
- Intentionally not executed:
  - No project start, no Docker, no tests, no external services
- Claims requiring manual verification:
  - Runtime browser behavior, responsive rendering, and live LAN interactions
  - Actual throughput and timing behavior for worker queues and media processing

## 3. Repository / Requirement Mapping Summary
- Prompt core goal mapped:
  - Offline full-stack center platform covering auth/account approval, registration/team/advisor lifecycle, security check-in controls, community moderation, search, and asset lifecycle.
- Core flows mapped to implementation:
  - Auth/bootstrap/approval: repo/apps/backend/src/routes/auth/publicRoutes.js:9, repo/apps/backend/src/routes/auth/adminRoutes.js:6
  - Registration/team/advisor: repo/apps/backend/src/routes/registration/lifecycleRoutes.js:155, repo/apps/backend/src/routes/registration/advisorRoutes.js:114, repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:6
  - Security: repo/apps/backend/src/routes/security/checkinRoutes.js:9, repo/apps/backend/src/routes/security/auditRoutes.js:4
  - Community/moderation: repo/apps/backend/src/routes/community/engagementRoutes.js:131, repo/apps/backend/src/routes/community/moderationRoutes.js:4
  - Facilities lifecycle/import/history: repo/apps/backend/src/routes/facilities/schedulingRoutes.js:12, repo/apps/backend/src/routes/facilities/importRoutes.js:6, repo/apps/backend/src/routes/facilities/auditRoutes.js:4
  - Search/admin controls: repo/apps/backend/src/routes/search/queryRoutes.js:49, repo/apps/backend/src/routes/search/adminRoutes.js:6
  - Assets/dedupe/publish: repo/apps/backend/src/routes/assets/uploadRoutes.js:8, repo/apps/backend/src/routes/assets/manageRoutes.js:5, repo/apps/worker/src/start.js:157

## 4. Section-by-section Review

### 1. Hard Gates

#### 1.1 Documentation and static verifiability
- Conclusion: Partial Pass
- Rationale:
  - Positive: startup and smoke verification instructions now exist and are statically usable.
  - Gap: documentation authority is ambiguous because two API/spec trees coexist with conflicting contracts.
- Evidence:
  - Startup and smoke path: repo/README.md:10, repo/SMOKE_VERIFICATION.md:10
  - Conflicting API contract examples:
    - docs/api-spec.md:177 (reports include post/comment/user)
    - repo/docs/api-spec.md:54 (reports restricted to post/comment)
    - docs/api-spec.md:189 (no facilities class create in that table section)
    - repo/docs/api-spec.md:31 (facilities class create documented)
- Manual verification note:
  - Human reviewer must choose which documentation tree is authoritative before endpoint-by-endpoint verification.

#### 1.2 Material deviation from Prompt
- Conclusion: Pass
- Rationale:
  - Implementation remains centered on the requested business domains and offline architecture.
- Evidence:
  - Route registration for all required domains: repo/apps/backend/src/server.js:188
  - Team/advisor flow: repo/apps/backend/src/routes/registration/lifecycleRoutes.js:215
  - Security anti-passback path: repo/apps/backend/src/routes/security/checkinRoutes.js:76
  - Search + local assets: repo/apps/backend/src/routes/search/queryRoutes.js:49, repo/apps/backend/src/routes/assets/uploadRoutes.js:8

### 2. Delivery Completeness

#### 2.1 Coverage of explicitly stated core requirements
- Conclusion: Partial Pass
- Rationale:
  - Core modules and endpoints exist for the stated flows.
  - Static evidence is strong, but runtime behavior claims remain out of scope.
- Evidence:
  - First-admin bootstrap and account approval: repo/apps/backend/src/routes/auth/publicRoutes.js:9, repo/apps/backend/src/routes/auth/adminRoutes.js:19
  - Class/session lifecycle: repo/apps/backend/src/routes/facilities/schedulingRoutes.js:12, repo/apps/backend/src/routes/facilities/schedulingRoutes.js:118
  - Advisor finalization with state preconditions: repo/apps/backend/src/routes/registration/advisorRoutes.js:22, repo/apps/backend/src/routes/registration/advisorRoutes.js:75

#### 2.2 0-to-1 end-to-end deliverable shape
- Conclusion: Partial Pass
- Rationale:
  - Project structure is complete and product-like.
  - Static verification remains slowed by documentation authority conflict and some untested edge conditions.
- Evidence:
  - Multi-app structure with worker and tests: repo/apps/backend/package.json:8, repo/apps/web/package.json:10, repo/apps/worker/package.json:1
  - Smoke flow document present: repo/SMOKE_VERIFICATION.md:1

### 3. Engineering and Architecture Quality

#### 3.1 Structure and module decomposition
- Conclusion: Pass
- Rationale:
  - Backend is decomposed by domain routes/services; frontend is componentized by feature area.
- Evidence:
  - Backend modular entrypoints: repo/apps/backend/src/routes/registration.js:1, repo/apps/backend/src/routes/security.js:1
  - Frontend modular views: repo/apps/web/src/App.svelte:57

#### 3.2 Maintainability and extensibility
- Conclusion: Partial Pass
- Rationale:
  - Core code structure is maintainable.
  - Divergent docs trees create maintainability debt and onboarding ambiguity.
- Evidence:
  - Divergent spec trees: docs/api-spec.md:1, repo/docs/api-spec.md:1
  - Divergent notes trees: docs/questions.md:1, repo/docs/questions.md:1

### 4. Engineering Details and Professionalism

#### 4.1 Error handling, logging, validation, API quality
- Conclusion: Partial Pass
- Rationale:
  - Strong baseline validation and centralized DB error mapping are present.
  - Some edge hardening gaps remain (lookup null semantics, bootstrap brute-force window).
- Evidence:
  - Centralized DB error mapping: repo/apps/backend/src/server.js:210
  - Lookup schema permits null identifiers: repo/apps/backend/src/routes/security/lookupRoutes.js:11, repo/apps/backend/src/routes/security/lookupRoutes.js:19, repo/apps/backend/src/routes/security/lookupRoutes.js:25
  - Missing lookup resolves to 404: repo/apps/backend/src/routes/security/lookupRoutes.js:41
  - Bootstrap endpoint is public token-gated with no local rate-limit logic in that route: repo/apps/backend/src/routes/auth/publicRoutes.js:9

#### 4.2 Product/service shape vs sample/demo
- Conclusion: Pass
- Rationale:
  - The delivery resembles a real service stack (API, web, worker, migrations, tests, smoke doc), not a single-file demo.
- Evidence:
  - Backend startup and migrations: repo/apps/backend/src/start.js:29
  - Worker queue processing: repo/apps/worker/src/start.js:157

### 5. Prompt Understanding and Requirement Fit

#### 5.1 Business-goal fit and implicit constraints
- Conclusion: Partial Pass
- Rationale:
  - Core business objective is implemented across required domains.
  - Remaining risks are mostly security-hardening and documentation-consistency concerns rather than missing major features.
- Evidence:
  - Registration/advisor workflow: repo/apps/backend/src/routes/registration/advisorRoutes.js:114
  - Security exception logging: repo/apps/backend/src/routes/security/checkinRoutes.js:93, repo/apps/backend/src/routes/security/checkinRoutes.js:129
  - Community moderation queue/actions: repo/apps/backend/src/routes/community/moderationRoutes.js:4

### 6. Aesthetics (frontend)

#### 6.1 Visual and interaction quality
- Conclusion: Cannot Confirm Statistically
- Rationale:
  - Static code shows structured layout and role-based UI partitioning, but visual correctness and interaction polish require runtime observation.
- Evidence:
  - Layout system and theming: repo/apps/web/src/App.svelte:112
  - Feature component composition: repo/apps/web/src/App.svelte:57
- Manual verification note:
  - Browser-based review on desktop/mobile is required for final visual acceptance.

## 5. Issues / Suggestions (Severity-Rated)

### [High] 1) Conflicting documentation authority across parallel doc trees
- Severity: High
- Title: Conflicting API/behavior contracts between docs/ and repo/docs/
- Conclusion: Fail (for static verifiability hard gate)
- Evidence:
  - docs/api-spec.md:177 (reports include user target shape)
  - repo/docs/api-spec.md:54 (reports restricted to post/comment)
  - docs/api-spec.md:189 (facilities table section omits POST class/session)
  - repo/docs/api-spec.md:31 and repo/docs/api-spec.md:34 (POST class/session documented)
  - docs/questions.md:43 (seats claim pending does not consume)
  - repo/docs/questions.md:10 (seats claim pending does consume)
  - Live code confirms pending is counted: repo/apps/backend/src/services/registrationEligibilityService.js:89
- Impact:
  - Static reviewers/operators can follow the wrong contract and produce incorrect acceptance conclusions.
- Minimum actionable fix:
  - Declare a single authoritative docs tree (prefer repo/docs).
  - Deprecate or remove stale duplicate docs, or add explicit top-level pointers and stale-file warnings.

### [Medium] 2) First-admin bootstrap endpoint lacks visible brute-force throttling
- Severity: Medium
- Title: Token-protected bootstrap route is public but not rate-limited
- Conclusion: Partial Fail
- Evidence:
  - Public bootstrap entrypoint: repo/apps/backend/src/routes/auth/publicRoutes.js:9
  - Token-only gate logic: repo/apps/backend/src/routes/auth/publicRoutes.js:31
  - No local redis/rate-limit usage in that route file (static grep scan showed no matches for redis/incr/rate)
- Impact:
  - During first-admin window, repeated token-guess attempts are not visibly throttled at route level.
- Minimum actionable fix:
  - Add IP/session-window throttling and audit logs for bootstrap token failures.
  - Consider one-time setup command path for non-demo bootstrap.

### [Medium] 3) Security lookup schema accepts null identifiers, causing weak error semantics
- Severity: Medium
- Title: Required identifier fields are allowed to be null and collapse into 404 flow
- Conclusion: Partial Fail
- Evidence:
  - anyOf requires field presence only: repo/apps/backend/src/routes/security/lookupRoutes.js:11
  - Field schema allows null: repo/apps/backend/src/routes/security/lookupRoutes.js:19 and repo/apps/backend/src/routes/security/lookupRoutes.js:25
  - Miss path returns IDENTIFIER_NOT_FOUND 404: repo/apps/backend/src/routes/security/lookupRoutes.js:41
- Impact:
  - Malformed requests can bypass intended bad-request semantics and return misleading not-found responses.
- Minimum actionable fix:
  - Require one non-empty string identifier with explicit guard logic.
  - Return deterministic 400 for null/empty dual-input payloads.

### [Medium] 4) Asset dedupe still exposes cross-user content existence signal
- Severity: Medium (Suspected Risk)
- Title: Foreign-owner dedupe response still reveals whether identical content exists
- Conclusion: Partial Fail
- Evidence:
  - Hash existence check: repo/apps/backend/src/routes/assets/uploadRoutes.js:30
  - Foreign-owner path returns dedupe signal: repo/apps/backend/src/routes/assets/uploadRoutes.js:36
  - Tests explicitly validate this behavior: repo/apps/backend/test/adminSurfaceCoverage.test.js:250
- Impact:
  - Attackers can probe existence of known content fingerprints even without asset identity disclosure.
- Minimum actionable fix:
  - Return indistinguishable response for unknown ownership case, or enforce per-owner dedupe only.

### [Low] 5) Test execution guidance is present but fragmented
- Severity: Low
- Title: Test entry points exist but are not clearly centralized in README
- Conclusion: Partial Fail
- Evidence:
  - Backend test command: repo/apps/backend/package.json:8
  - Web test command: repo/apps/web/package.json:10
  - Smoke flow exists separately: repo/SMOKE_VERIFICATION.md:1
  - README startup section has no explicit consolidated test workflow section: repo/README.md:10
- Impact:
  - New reviewers may discover test workflows slower than necessary.
- Minimum actionable fix:
  - Add a concise Testing section in README linking backend, web, and smoke verification commands.

## 6. Security Review Summary

### Authentication entry points
- Conclusion: Pass
- Evidence:
  - Auth routes and session validation are enforced centrally: repo/apps/backend/src/server.js:104
  - Lockout/account-state checks in login: repo/apps/backend/src/routes/auth/publicRoutes.js:147

### Route-level authorization
- Conclusion: Pass
- Evidence:
  - Role guard decorator and route use: repo/apps/backend/src/server.js:175
  - Admin/security/moderation route protections: repo/apps/backend/src/routes/auth/adminRoutes.js:6, repo/apps/backend/src/routes/security/checkinRoutes.js:10, repo/apps/backend/src/routes/community/moderationRoutes.js:5

### Object-level authorization
- Conclusion: Partial Pass
- Evidence:
  - Asset ownership/admin checks: repo/apps/backend/src/services/assetRouteService.js:43
  - Team owner/manager checks: repo/apps/backend/src/services/registrationEligibilityService.js:44
  - Remaining concern: dedupe existence oracle signal for foreign-owner case (Issue #4)

### Function-level authorization
- Conclusion: Partial Pass
- Evidence:
  - Operation-level restrictions are present across approve/reject/manage flows.
  - Remaining concern: bootstrap function is public and token-only without explicit throttling (Issue #2).

### Tenant / user data isolation
- Conclusion: Cannot Confirm Statistically
- Evidence:
  - Design appears single-center/single-tenant; user-level ownership checks exist in many paths.
  - No explicit tenant partition model identified in schema from static review.

### Admin / internal / debug protection
- Conclusion: Pass
- Evidence:
  - Admin routes protected by facilities_admin role: repo/apps/backend/src/routes/auth/adminRoutes.js:6, repo/apps/backend/src/routes/search/adminRoutes.js:6
  - No explicit debug bypass endpoints found in reviewed route modules.

## 7. Tests and Logging Review

### Unit tests
- Conclusion: Partial Pass
- Evidence:
  - Utility-policy tests exist (auth/web/security policy suites): repo/apps/backend/test/authSecurity.test.js:70, repo/apps/backend/test/webPolicy.test.js:5, repo/apps/backend/test/securityPolicy.test.js:5

### API / integration tests
- Conclusion: Partial Pass
- Evidence:
  - Coverage exists for bootstrap/admin/search/facilities/assets/security/community flows: repo/apps/backend/test/adminSurfaceCoverage.test.js:29, repo/apps/backend/test/securityLookupFlow.test.js:48, repo/apps/backend/test/moderationFlow.test.js:33
  - Remaining gaps tied to open issues (#2, #3, #4) are not explicitly asserted.

### Logging categories / observability
- Conclusion: Partial Pass
- Evidence:
  - Fastify request logging and centralized error handler: repo/apps/backend/src/server.js:22, repo/apps/backend/src/server.js:228
  - Worker startup and failure logs: repo/apps/worker/src/start.js:269, repo/apps/worker/src/start.js:277

### Sensitive-data leakage risk in logs / responses
- Conclusion: Partial Pass
- Evidence:
  - Mobile masking is used in lookup/admin lists: repo/apps/backend/src/routes/security/lookupRoutes.js:29, repo/apps/backend/src/routes/auth/adminRoutes.js:11
  - Error logging dumps raw error objects; full runtime leakage impact cannot be confirmed statically: repo/apps/backend/src/server.js:228

## 8. Test Coverage Assessment (Static Audit)

### 8.1 Test Overview
- Unit/API tests exist:
  - Backend Node test entry: repo/apps/backend/package.json:8
  - Web Playwright test entry: repo/apps/web/package.json:10
- Frameworks:
  - Node test runner for backend integration/unit style suites
  - Playwright for frontend flows
- Test entry points:
  - Backend: repo/apps/backend/test/*.test.js
  - Web: repo/apps/web/tests/*.spec.js, repo/apps/web/playwright.config.js:3
- Documentation guidance:
  - Smoke verification steps are documented: repo/SMOKE_VERIFICATION.md:1
  - Consolidated README testing section is limited (Issue #5)

### 8.2 Coverage Mapping Table
| Requirement / Risk Point | Mapped Test Case(s) | Key Assertion / Fixture / Mock | Coverage Assessment | Gap | Minimum Test Addition |
|---|---|---|---|---|---|
| Password lockout + account-state gates | repo/apps/backend/test/authSecurity.test.js:70, repo/apps/backend/test/authCsrfIntegration.test.js:27 | ACCOUNT_LOCKED_15_MIN at repo/apps/backend/test/authSecurity.test.js:164; ACCOUNT_PENDING/REJECTED/DISABLED at repo/apps/backend/test/authCsrfIntegration.test.js:152 | sufficient | none material | add parallel-attempt lockout race test |
| Bootstrap first-admin flow | repo/apps/backend/test/adminSurfaceCoverage.test.js:29 | token-protected and one-time checks at repo/apps/backend/test/adminSurfaceCoverage.test.js:46 and repo/apps/backend/test/adminSurfaceCoverage.test.js:60 | basically covered | no brute-force/rate-limit coverage | add repeated invalid token burst test expecting 429/lock behavior once implemented |
| Registration duplicate/quota/overlap | repo/apps/backend/test/registrationFlow.test.js:31 and repo/apps/backend/test/registrationFlow.test.js:92 | DUPLICATE_REGISTRATION and TEAM_OVERLAPPING_SESSION at repo/apps/backend/test/registrationFlow.test.js:53 and repo/apps/backend/test/registrationFlow.test.js:125 | sufficient | none material | add higher-concurrency stress assertion |
| Advisor finalization integrity | repo/apps/backend/test/advisorApprovalFlow.test.js:31 and repo/apps/backend/test/advisorApprovalFlow.test.js:71 | approve/reject final statuses verified | basically covered | no stale-request/state-conflict assertions | add tests for REGISTRATION_STATE_CONFLICT / TEAM_REGISTRATION_STATE_CONFLICT paths |
| Security anti-passback and exception logging | repo/apps/backend/test/checkinSecurityFlow.test.js:65 | ANTI_PASSBACK_BLOCKED and exception inserts at repo/apps/backend/test/checkinSecurityFlow.test.js:119 and repo/apps/backend/test/checkinSecurityFlow.test.js:152 | sufficient | no null-identifier validation case | add lookup payload null/empty validation tests |
| Community rate limits + moderation queue | repo/apps/backend/test/socialRateLimit.test.js:71 and repo/apps/backend/test/moderationFlow.test.js:33 | MAX_6/MAX_30 checks and moderation action audit at repo/apps/backend/test/moderationFlow.test.js:90 | sufficient | limited malformed-report edge assertions | add REPORT_TARGET_NOT_FOUND and invalid targetType tests |
| Facilities CSV all_or_nothing semantics | repo/apps/backend/test/facilitiesFlow.test.js:146 and repo/apps/backend/test/facilitiesFlow.test.js:221 | mixed-order all_or_nothing asserts zero inserts | sufficient | malformed CSV parser-failure path not asserted | add malformed CSV syntax test expecting deterministic 400/validation error contract |
| Facilities class/session UI wiring | repo/apps/web/tests/smoke.spec.js:187 | endpoint-call assertions with API mocks | insufficient | does not validate backend schema/format contract at runtime | add backend-connected UI integration test for datetime conversion and class/session mutation |
| Asset dedupe privacy boundary | repo/apps/backend/test/adminSurfaceCoverage.test.js:205 | foreign owner gets deduplicated true, no assetId/originalUrl at repo/apps/backend/test/adminSurfaceCoverage.test.js:250 | insufficient | boolean existence oracle remains untested as risk acceptance decision | add policy test for indistinguishable response if oracle is to be removed |

### 8.3 Security Coverage Audit
- Authentication coverage: sufficient
  - Evidence: repo/apps/backend/test/authSecurity.test.js:70, repo/apps/backend/test/authCsrfIntegration.test.js:27
- Route authorization coverage: basically covered
  - Evidence: repo/apps/backend/test/securityLookupFlow.test.js:244, repo/apps/backend/test/adminSurfaceCoverage.test.js:74
- Object-level authorization coverage: basically covered
  - Evidence: repo/apps/backend/test/assetPipeline.test.js:104, repo/apps/backend/test/mutationOperations.test.js:130
  - Residual risk: dedupe oracle behavior is currently accepted by tests (Issue #4).
- Tenant/data isolation coverage: cannot confirm
  - Evidence: no explicit tenant-partition tests identified; design appears single-tenant.
- Admin/internal protection coverage: basically covered
  - Evidence: bootstrap/admin/search/facilities admin tests in repo/apps/backend/test/adminSurfaceCoverage.test.js:29 and repo/apps/backend/test/adminSurfaceCoverage.test.js:130
  - Residual risk: bootstrap brute-force controls are not tested (Issue #2).

### 8.4 Final Coverage Judgment
- Final Coverage Judgment: Partial Pass
- Boundary explanation:
  - Major happy paths and many auth/authorization/facilities/security/moderation flows are covered.
  - Remaining uncovered risks (bootstrap throttling, null-identifier validation semantics, dedupe oracle policy decision, docs-authority drift effects) mean severe defects could still slip while most suites pass.

## 9. Final Notes
- Static-only boundary respected; no runtime execution claims are made.
- Iteration-2 high findings around advisor-state overwrite, datetime-local contract mismatch, all_or_nothing partial commits, moderation target-type looseness, and missing smoke artifact are now resolved in current codebase state.
- Remaining acceptance risk is dominated by documentation authority consistency and focused security-hardening edge cases.
