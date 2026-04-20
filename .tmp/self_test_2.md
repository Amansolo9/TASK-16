# Delivery Acceptance and Project Architecture Audit (Static-Only, Iteration 5)

Date: 2026-04-06

## 1. Verdict
- Overall conclusion: Fail
- Primary drivers:
  - High-severity security identity ambiguity remains in security mobile lookup flows.
  - High-severity documentation verifiability gate is broken because declared authoritative docs are currently untracked in git.

## 2. Scope and Static Verification Boundary
- Reviewed:
  - Documentation and config: repo/README.md, repo/.gitignore, repo/docs/api-spec.md, repo/docs/questions.md
  - Backend architecture and security flows: repo/apps/backend/src/routes/security/lookupRoutes.js, repo/apps/backend/src/routes/security/checkinRoutes.js, repo/apps/backend/src/routes/auth/publicRoutes.js, repo/apps/backend/migrations/001_init.sql
  - Frontend security wiring: repo/apps/web/src/components/SecurityView.svelte
  - Tests: repo/apps/backend/test/securityLookupFlow.test.js, repo/apps/web/tests/live.integration.spec.js
  - Repository tracking state evidence (static git metadata):
    - `git status --short -- docs`
    - `git ls-files README.md docs/api-spec.md docs/questions.md docs/design.md`
    - `git ls-files .env .env.example .gitignore`
- Not executed by design:
  - No project startup
  - No Docker run
  - No backend/web tests run
  - No runtime HTTP/manual browser interactions
- Manual verification required:
  - Real runtime behavior under full deployment
  - Browser/device rendering and interaction quality in production-like environment

## 3. Iteration-5 Delta Summary

### 3.1 Resolved Since Iteration 4
- Security UI payload mismatch appears resolved:
  - Frontend now omits empty optional fields when building lookup/check-in payloads: repo/apps/web/src/components/SecurityView.svelte:52, repo/apps/web/src/components/SecurityView.svelte:55, repo/apps/web/src/components/SecurityView.svelte:56, repo/apps/web/src/components/SecurityView.svelte:79
  - Backend lookup now enforces exactly one non-empty identifier: repo/apps/backend/src/routes/security/lookupRoutes.js:20, repo/apps/backend/src/routes/security/lookupRoutes.js:22
  - Backend check-in now trims/guards building and override behavior more defensively: repo/apps/backend/src/routes/security/checkinRoutes.js:18, repo/apps/backend/src/routes/security/checkinRoutes.js:25, repo/apps/backend/src/routes/security/checkinRoutes.js:80
- Regression-focused tests were expanded for this contract:
  - Backend null/both identifier rejection checks: repo/apps/backend/test/securityLookupFlow.test.js:89, repo/apps/backend/test/securityLookupFlow.test.js:95, repo/apps/backend/test/securityLookupFlow.test.js:97, repo/apps/backend/test/securityLookupFlow.test.js:103
  - Web integration payload-shape assertions: repo/apps/web/tests/live.integration.spec.js:176, repo/apps/web/tests/live.integration.spec.js:178, repo/apps/web/tests/live.integration.spec.js:188, repo/apps/web/tests/live.integration.spec.js:190, repo/apps/web/tests/live.integration.spec.js:202
- Bootstrap brute-force controls now exist in-route:
  - Failure window and limit: repo/apps/backend/src/routes/auth/publicRoutes.js:9, repo/apps/backend/src/routes/auth/publicRoutes.js:10
  - Explicit 429 response and warn logging: repo/apps/backend/src/routes/auth/publicRoutes.js:39, repo/apps/backend/src/routes/auth/publicRoutes.js:41
- Advisor binding dedupe/state hardening is present:
  - Unique constraint migration: repo/apps/backend/migrations/008_advisor_binding_dedupe.sql:16
  - Idempotent request path and status gating: repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:36, repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:78, repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:89
- Secret hygiene improved from earlier iterations:
  - `.env` is no longer tracked (git ls-files returned only `.env.example` and `.gitignore`).

### 3.2 New/Remaining Material Risks
- Security identity ambiguity remains for mobile-based lookup under duplicate mobile values.
- Documentation hard gate regressed at delivery layer because `repo/docs/` is currently untracked despite being declared authoritative.

## 4. Section-by-Section Review

### 4.1 Hard Gates

#### 4.1.1 Documentation and static verifiability
- Conclusion: Fail
- Evidence:
  - README declares authoritative docs under `repo/docs`: repo/README.md:27, repo/README.md:28
  - The docs themselves declare authority: repo/docs/api-spec.md:3, repo/docs/questions.md:3
  - Repository tracking state shows docs directory is untracked:
    - `git status --short -- docs` => `?? docs/`
    - `git ls-files README.md docs/api-spec.md docs/questions.md docs/design.md` => `README.md` only
  - `.gitignore` does not exclude docs paths, so omission is not due ignore rules: repo/.gitignore:4, repo/.gitignore:6, repo/.gitignore:7
- Impact:
  - A clean clone of tracked content cannot rely on the declared authoritative documentation set, breaking static acceptance reproducibility.

#### 4.1.2 Material deviation from prompt intent
- Conclusion: Partial Pass
- Rationale:
  - Core domain coverage remains broad and implementation depth is strong.
  - Remaining high-severity lookup identity ambiguity impacts a core security-desk workflow.

### 4.2 Delivery Completeness

#### 4.2.1 Core requirement surface coverage
- Conclusion: Partial Pass
- Rationale:
  - Auth, registration, security check-in, community, facilities, search, and assets are all represented in code and tests.
  - A high-risk security identity edge remains unresolved.

#### 4.2.2 End-to-end product readiness (static assessment)
- Conclusion: Partial Fail
- Rationale:
  - Functional shape is strong, but identity ambiguity and docs delivery inconsistency prevent clean acceptance.

### 4.3 Engineering and Architecture Quality

#### 4.3.1 Modularity and decomposition
- Conclusion: Pass
- Rationale:
  - Route decomposition remains clear across domain modules.

#### 4.3.2 Maintainability and consistency
- Conclusion: Partial Pass
- Rationale:
  - Code quality improved in key security and registration paths.
  - Documentation source-of-truth is currently inconsistent with tracked repository state.

### 4.4 Engineering Details and Professionalism

#### 4.4.1 Validation, error handling, and domain correctness
- Conclusion: Partial Fail
- Rationale:
  - Validation has improved materially in lookup/check-in payload handling.
  - Domain identity correctness for mobile lookup remains ambiguous when duplicates exist.

#### 4.4.2 Product-shape readiness
- Conclusion: Partial Pass
- Rationale:
  - The stack is product-shaped, but hard-gate doc reproducibility and lookup identity ambiguity block full acceptance.

### 4.5 Prompt Understanding and Requirement Fit
- Conclusion: Partial Pass
- Rationale:
  - Prompt intent is clearly implemented across most areas.
  - Security checkpoint identity resolution still has a material edge-case gap.

### 4.6 Frontend Aesthetics and UX
- Conclusion: Cannot Confirm Statically
- Rationale:
  - Static review shows coherent component flows.
  - Runtime rendering, responsiveness, and interaction quality require execution.

## 5. Severity-Rated Findings

### [High] 1) Mobile identifier lookup can return ambiguous user identity
- Severity: High
- Title: Non-unique mobile storage + first-row lookup behavior can misidentify a participant
- Evidence:
  - Users schema does not enforce mobile uniqueness: repo/apps/backend/migrations/001_init.sql:17
  - Signup uniqueness guard checks only username: repo/apps/backend/src/routes/auth/publicRoutes.js:101
  - Product docs explicitly acknowledge mobile is not globally unique: repo/README.md:215
  - Security lookup by mobile decrypts and filters by value only: repo/apps/backend/src/routes/security/lookupRoutes.js:30
  - Response always returns first row (`result.rows[0]`) with no ambiguity handling: repo/apps/backend/src/routes/security/lookupRoutes.js:33
- Impact:
  - Security officers can receive a valid-but-wrong user identity for a shared mobile, with downstream check-in/check-out and exception audits attached to the wrong person.
- Minimum actionable fix:
  - Enforce mobile uniqueness for identities intended for security lookup, or make mobile lookup explicitly non-authoritative.
  - Add deterministic ambiguity handling (`>1` rows => 409 `IDENTIFIER_AMBIGUOUS`), requiring badge fallback.
  - Add test coverage for duplicate-mobile lookup ambiguity handling.

### [High] 2) Authoritative docs are declared but not tracked in git
- Severity: High
- Title: Delivery hard gate broken by untracked documentation authority path
- Evidence:
  - README declares `repo/docs/` as authoritative: repo/README.md:27, repo/README.md:28
  - Files under `repo/docs` self-declare authority: repo/docs/api-spec.md:3, repo/docs/api-spec.md:5, repo/docs/questions.md:3
  - Git tracking evidence:
    - `git status --short -- docs` => `?? docs/`
    - `git ls-files README.md docs/api-spec.md docs/questions.md docs/design.md` => `README.md` only
  - Docs are not git-ignored: repo/.gitignore:4, repo/.gitignore:6, repo/.gitignore:7
- Impact:
  - Static reviewers relying on tracked repository state cannot obtain the declared source-of-truth documentation.
  - Delivery reproducibility and auditability degrade significantly.
- Minimum actionable fix:
  - Add and commit `repo/docs/**` to version control, or adjust README authority claims to tracked files only.
  - Re-run static doc consistency checks against tracked files after correction.

### [Medium] 3) Security lookup tests do not cover duplicate-mobile ambiguity
- Severity: Medium
- Title: Lookup tests validate single-record mobile lookup but not multi-record conflict behavior
- Evidence:
  - Existing lookup test uses one target mobile and expects direct success: repo/apps/backend/test/securityLookupFlow.test.js:54, repo/apps/backend/test/securityLookupFlow.test.js:70, repo/apps/backend/test/securityLookupFlow.test.js:77
  - Current coverage added null/both-identifier guards but not duplicate-mobile conflict behavior: repo/apps/backend/test/securityLookupFlow.test.js:89, repo/apps/backend/test/securityLookupFlow.test.js:97
- Impact:
  - A high-impact identity ambiguity bug can persist undetected while the security lookup suite still passes.
- Minimum actionable fix:
  - Add a test creating two users sharing mobile and assert deterministic conflict behavior (or explicit fallback policy).

## 6. Security Review Summary

### Authentication and session controls
- Conclusion: Pass
- Evidence:
  - Login and account-state enforcement: repo/apps/backend/src/routes/auth/publicRoutes.js:122
  - Session/role guards centralized in server stack (unchanged from prior iterations)

### Authorization model
- Conclusion: Pass
- Evidence:
  - Security routes remain role-protected and schema-validated: repo/apps/backend/src/routes/security/lookupRoutes.js:7, repo/apps/backend/src/routes/security/checkinRoutes.js:9

### Identity assurance in security workflow
- Conclusion: Partial Fail
- Driver:
  - Mobile-based lookup identity ambiguity (Finding #1)

### Abuse resistance and hardening
- Conclusion: Improved but Partial Pass
- Evidence:
  - Bootstrap failure throttling and logging now present: repo/apps/backend/src/routes/auth/publicRoutes.js:9, repo/apps/backend/src/routes/auth/publicRoutes.js:39, repo/apps/backend/src/routes/auth/publicRoutes.js:41

## 7. Tests and Logging Assessment (Static)

### Coverage strengths
- Security payload contract hardening is now tested in backend and web suites:
  - repo/apps/backend/test/securityLookupFlow.test.js:89
  - repo/apps/web/tests/live.integration.spec.js:176

### Coverage gaps tied to open findings
- No duplicate-mobile ambiguity scenario coverage in security lookup tests (Finding #3).
- Documentation tracking integrity is not verified by test suite and must be gated by repository hygiene checks.

### Logging and observability
- Bootstrap token failures are now logged with IP and attempt count in-route: repo/apps/backend/src/routes/auth/publicRoutes.js:39
- Additional runtime observability claims remain manual-verification territory because execution was not performed.

## 8. Final Coverage Judgment
- Final Coverage Judgment: Partial Pass
- Rationale:
  - Coverage breadth and quality improved versus earlier iterations, especially around the prior lookup/check-in payload mismatch.
  - However, the highest-impact remaining identity ambiguity path is still not directly tested, and docs authority is currently not reproducible from tracked repository state.

## 9. Final Notes
- This audit is strictly static-only and makes no runtime behavior claims.
- Iteration-4 high finding (security null-payload contract mismatch) appears resolved in current code and test artifacts.
- Acceptance remains blocked by two high-severity issues:
  - Mobile identity ambiguity in security lookup.
  - Untracked authoritative docs path in git-delivered repository state.
