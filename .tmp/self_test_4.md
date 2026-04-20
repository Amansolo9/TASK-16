# Delivery Acceptance and Project Architecture Audit (Static-Only, Iteration 6)

Date: 2026-04-06

## 1. Verdict
- Overall conclusion: Fail
- Primary drivers:
  - High-severity delivery hard-gate failure: declared authoritative docs and smoke checklist are not currently tracked in git-delivered state.
  - Multiple medium-severity correctness/integrity issues remain in registration and documentation contracts.
  - Prior iteration's high-severity mobile-lookup ambiguity finding is now resolved in both route logic and tests.

## 2. Scope and Static Verification Boundary
- Reviewed (static only):
  - Delivery/docs/config surfaces:
    - `repo/README.md`
    - `repo/docs/api-spec.md`
    - `repo/docs/questions.md`
    - `repo/.gitignore`
    - `repo/SMOKE_VERIFICATION.md`
  - Backend architecture and risk surfaces:
    - `repo/apps/backend/src/server.js`
    - `repo/apps/backend/src/config.js`
    - `repo/apps/backend/src/routes/**`
    - `repo/apps/backend/src/services/**`
    - `repo/apps/backend/src/validation/**`
    - `repo/apps/backend/migrations/*.sql`
    - `repo/apps/worker/src/start.js`
  - Frontend product-flow surfaces:
    - `repo/apps/web/src/App.svelte`
    - `repo/apps/web/src/components/RegistrationView.svelte`
    - `repo/apps/web/src/components/FacilitiesView.svelte`
    - `repo/apps/web/src/components/SecurityView.svelte`
  - Static test inventory and coverage mapping:
    - `repo/apps/backend/test/*.test.js`
    - `repo/apps/web/tests/*.spec.js`
- Repository-state evidence commands run (static metadata only):
  - `git status --short -- README.md docs/api-spec.md docs/questions.md SMOKE_VERIFICATION.md .env .env.example .gitignore`
  - `git ls-files README.md docs/api-spec.md docs/questions.md SMOKE_VERIFICATION.md .env .env.example .gitignore`
- Key evidence output:

```text
---STATUS---
D  .env
 M .env.example
 M .gitignore
 M README.md
?? SMOKE_VERIFICATION.md
?? docs/api-spec.md
?? docs/questions.md
---LSFILES---
.env.example
.gitignore
README.md
```

- Not executed by design:
  - No project startup
  - No Docker run
  - No backend/frontend test execution
  - No runtime/manual browser interaction

## 3. Iteration-6 Delta Summary

### 3.1 Resolved Since Iteration 5
- Security mobile-lookup ambiguity is now explicitly handled in route logic:
  - mobile lookup now limits and detects multiple matches: `repo/apps/backend/src/routes/security/lookupRoutes.js:35`
  - deterministic conflict response (`IDENTIFIER_AMBIGUOUS` + `USE_BADGE_CODE`): `repo/apps/backend/src/routes/security/lookupRoutes.js:40`
- Regression coverage now exists for duplicate-mobile ambiguity:
  - explicit test case and assertions: `repo/apps/backend/test/securityLookupFlow.test.js:106`, `repo/apps/backend/test/securityLookupFlow.test.js:120`, `repo/apps/backend/test/securityLookupFlow.test.js:121`

### 3.2 New/Remaining Material Risks
- Authoritative documentation and smoke-check artifacts are currently untracked in delivery state.
- API docs contain at least one authorization contract mismatch versus implementation.
- Registration/team data integrity and read-model issues remain (details in Findings).

## 4. Section-by-Section Review

### 4.1 Hard Gates

#### 4.1.1 Documentation and static verifiability
- Conclusion: Fail
- Evidence:
  - README declares docs authority and smoke checklist dependency: `repo/README.md:27`, `repo/README.md:37`, `repo/README.md:127`
  - docs files self-declare authority: `repo/docs/api-spec.md:3`, `repo/docs/questions.md:3`
  - current git-tracked state excludes those artifacts (`docs/*` and `SMOKE_VERIFICATION.md` untracked; see Scope evidence block)

#### 4.1.2 Material deviation from prompt intent
- Conclusion: Partial Pass
- Rationale:
  - Core feature surface remains broadly implemented across auth, registration, security, facilities, moderation, search, and assets.
  - Remaining medium-level defects affect data quality and contract clarity.

### 4.2 Delivery Completeness

#### 4.2.1 Core requirement surface coverage
- Conclusion: Partial Pass
- Rationale:
  - Most prompt requirements are represented in code and tests.
  - Delivery artifacts and some domain edge-cases are still inconsistent.

#### 4.2.2 End-to-end product readiness (static assessment)
- Conclusion: Partial Fail
- Rationale:
  - Product shape is strong, but hard-gate docs-tracking failure blocks acceptance.

### 4.3 Engineering and Architecture Quality

#### 4.3.1 Modularity and decomposition
- Conclusion: Pass
- Rationale:
  - Routes/services are cleanly split by domain (`auth`, `registration`, `security`, `community`, `facilities`, `search`, `assets`).

#### 4.3.2 Maintainability and consistency
- Conclusion: Partial Pass
- Rationale:
  - Architecture is maintainable overall.
  - Documentation contract drift and a few route-level integrity gaps reduce maintainability confidence.

### 4.4 Engineering Details and Professionalism

#### 4.4.1 Validation, error handling, and domain correctness
- Conclusion: Partial Fail
- Rationale:
  - Strong input validation in many areas.
  - Team-name validation and `/registration/my` read-model joining still permit incorrect/duplicated domain representations.

#### 4.4.2 Product-shape readiness
- Conclusion: Partial Pass
- Rationale:
  - Runtime-oriented flows appear product-shaped from static inspection.
  - Acceptance is blocked by hard-gate delivery evidence and medium correctness issues.

### 4.5 Prompt Understanding and Requirement Fit
- Conclusion: Partial Pass
- Rationale:
  - Security, moderation, search, facilities, and asset requirements are mostly represented.
  - Delivery authority chain (docs + smoke) is not currently reproducible from tracked artifacts.

### 4.6 Frontend Aesthetics and UX
- Conclusion: Cannot Confirm Statically
- Rationale:
  - Static structure indicates coherent role-based UX flows.
  - Real UX quality and cross-device behavior require runtime verification.

## 5. Severity-Rated Findings

### [High] 1) Declared authoritative docs and smoke checklist are not tracked in current delivery state
- Severity: High
- Evidence:
  - Authority/requirement claims in README: `repo/README.md:27`, `repo/README.md:37`, `repo/README.md:127`
  - docs files assert authority: `repo/docs/api-spec.md:3`, `repo/docs/questions.md:3`
  - git evidence shows `docs/api-spec.md`, `docs/questions.md`, and `SMOKE_VERIFICATION.md` are untracked (Scope section output)
- Impact:
  - A clean consumer of tracked repository state cannot reliably obtain the declared source-of-truth delivery documentation.
  - Static acceptance reproducibility is broken.
- Minimum actionable fix:
  - Add/commit `repo/docs/**` and `repo/SMOKE_VERIFICATION.md`, or revise README authority claims to only tracked artifacts.

### [Medium] 2) API-spec authorization contract mismatch for facilities export endpoint
- Severity: Medium
- Evidence:
  - API spec declares session-level access: `repo/docs/api-spec.md:31`
  - implementation requires `facilities_admin`: `repo/apps/backend/src/routes/facilities/auditRoutes.js:17`
- Impact:
  - Consumers following docs can implement invalid RBAC assumptions and encounter avoidable 403 behavior.
- Minimum actionable fix:
  - Align docs to implementation (or implementation to intended contract), then keep one authoritative source updated.

### [Medium] 3) Whitespace-only team names can persist as empty team names
- Severity: Medium
- Evidence:
  - team create schema allows any non-empty-length string (including whitespace): `repo/apps/backend/src/routes/registration/teamRoutes.js:93`
  - value is trimmed before insert: `repo/apps/backend/src/routes/registration/teamRoutes.js:98`
  - trimmer returns potentially empty string: `repo/apps/backend/src/validation/requestValidation.js:21`, `repo/apps/backend/src/validation/requestValidation.js:25`
  - insert executes with post-trim value without explicit non-empty guard: `repo/apps/backend/src/routes/registration/teamRoutes.js:102`
- Impact:
  - Team governance surfaces can contain blank/unusable names, reducing operational clarity and traceability.
- Minimum actionable fix:
  - Enforce non-whitespace team name (`pattern: "\\S"` and/or server-side `if (!name) return 400`).
  - Add regression test for whitespace-only team-name input.

### [Medium] 4) `/registration/my` can duplicate one registration into multiple rows when multiple advisor requests exist
- Severity: Medium
- Evidence:
  - endpoint query left-joins all advisor binding rows to each registration: `repo/apps/backend/src/routes/registration/catalogRoutes.js:58`, `repo/apps/backend/src/routes/registration/catalogRoutes.js:80`, `repo/apps/backend/src/routes/registration/catalogRoutes.js:103`
  - model allows multiple advisor rows per registration (unique pair is `registration_id + advisor_id`): `repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:87`, `repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:89`, `repo/apps/backend/migrations/008_advisor_binding_dedupe.sql:16`
  - tests already exercise multi-advisor request path: `repo/apps/backend/test/advisorApprovalFlow.test.js:128`, `repo/apps/backend/test/advisorApprovalFlow.test.js:130`
  - UI renders all returned rows directly: `repo/apps/web/src/components/RegistrationView.svelte:92`, `repo/apps/web/src/components/RegistrationView.svelte:438`
- Impact:
  - Users can see duplicated registration cards and conflicting advisor-state representations for one logical registration.
- Minimum actionable fix:
  - Return one row per logical registration (e.g., latest binding via `LATERAL` subquery or aggregate projection).
  - Add regression test asserting no duplicate records in `/registration/my` for multi-advisor scenarios.

### [Low] 5) Pending-user approval updates account status and role assignment without a transaction boundary
- Severity: Low
- Evidence:
  - account is set active first: `repo/apps/backend/src/routes/auth/adminRoutes.js:43`
  - role inserts happen afterward in loop: `repo/apps/backend/src/routes/auth/adminRoutes.js:49`, `repo/apps/backend/src/routes/auth/adminRoutes.js:51`
- Impact:
  - On mid-sequence failure, a user could be activated with incomplete role assignment.
- Minimum actionable fix:
  - Wrap approval status update + role inserts in one `withTx` transaction.

## 6. Security Review Summary

### Authentication/session controls
- Conclusion: Pass
- Evidence:
  - Account-state gates and lockout window: `repo/apps/backend/src/routes/auth/publicRoutes.js:139`, `repo/apps/backend/src/routes/auth/publicRoutes.js:151`, `repo/apps/backend/src/routes/auth/publicRoutes.js:154`
  - Origin/CSRF policy hook and validator: `repo/apps/backend/src/server.js:90`, `repo/apps/backend/src/server.js:91`, `repo/apps/backend/src/utils/webPolicy.js:44`, `repo/apps/backend/src/utils/webPolicy.js:61`, `repo/apps/backend/src/utils/webPolicy.js:64`

### Sensitive mobile field handling
- Conclusion: Pass
- Evidence:
  - Encryption key requirement at startup: `repo/apps/backend/src/config.js:1`, `repo/apps/backend/src/config.js:43`
  - encrypted storage + pgcrypto base schema: `repo/apps/backend/migrations/001_init.sql:1`, `repo/apps/backend/migrations/001_init.sql:17`
  - encrypted writes in signup/bootstrap: `repo/apps/backend/src/routes/auth/publicRoutes.js:75`, `repo/apps/backend/src/routes/auth/publicRoutes.js:113`
  - masked exposure in security/admin views: `repo/apps/backend/src/routes/auth/adminRoutes.js:9`, `repo/apps/web/src/components/SecurityView.svelte:141`

### Entry/security workflow controls
- Conclusion: Pass
- Evidence:
  - anti-passback block, cross-location logging, overtime logging: `repo/apps/backend/src/routes/security/checkinRoutes.js:78`, `repo/apps/backend/src/routes/security/checkinRoutes.js:98`, `repo/apps/backend/src/routes/security/checkinRoutes.js:134`
  - mobile ambiguity handling now deterministic: `repo/apps/backend/src/routes/security/lookupRoutes.js:35`, `repo/apps/backend/src/routes/security/lookupRoutes.js:40`

### Security risk conclusion
- Conclusion: Pass with residual low-level integrity concern
- Residual:
  - approval transactionality gap (Finding #5) is primarily consistency/integrity risk, not a direct external exploit vector.

## 7. Tests and Logging Assessment (Static)

- Execution status: Not executed (static-only audit).
- Static coverage matrix:

| Domain | Implementation Evidence | Static Test Evidence | Static Coverage Judgment |
|---|---|---|---|
| Auth lockout/account-state/CSRF | `repo/apps/backend/src/routes/auth/publicRoutes.js:139`, `repo/apps/backend/src/routes/auth/publicRoutes.js:151`, `repo/apps/backend/src/server.js:90`, `repo/apps/backend/src/utils/webPolicy.js:44` | `repo/apps/backend/test/authSecurity.test.js:25`, `repo/apps/backend/test/authCsrfIntegration.test.js:27` | Strong |
| Bootstrap + admin approval | `repo/apps/backend/src/routes/auth/publicRoutes.js:9`, `repo/apps/backend/src/routes/auth/adminRoutes.js:19` | `repo/apps/backend/test/adminSurfaceCoverage.test.js:25`, `repo/apps/backend/test/adminSurfaceCoverage.test.js:89` | Strong |
| Registration eligibility/race control | `repo/apps/backend/src/services/registrationEligibilityService.js:131`, `repo/apps/backend/src/services/registrationEligibilityService.js:176`, `repo/apps/backend/src/routes/registration/lifecycleRoutes.js:10`, `repo/apps/backend/src/routes/registration/lifecycleRoutes.js:182` | `repo/apps/backend/test/registrationFlow.test.js:31`, `repo/apps/backend/test/registrationFlow.test.js:128` | Strong |
| Advisor binding lifecycle | `repo/apps/backend/src/routes/registration/advisorRoutes.js:4`, `repo/apps/backend/src/routes/registration/bindingRequestRoutes.js:87` | `repo/apps/backend/test/advisorApprovalFlow.test.js:31`, `repo/apps/backend/test/advisorApprovalFlow.test.js:110`, `repo/apps/backend/test/advisorApprovalFlow.test.js:169` | Strong |
| Security lookup/check-in/exceptions | `repo/apps/backend/src/routes/security/lookupRoutes.js:40`, `repo/apps/backend/src/routes/security/checkinRoutes.js:78`, `repo/apps/backend/src/routes/security/auditRoutes.js:4` | `repo/apps/backend/test/securityLookupFlow.test.js:106`, `repo/apps/backend/test/checkinSecurityFlow.test.js:46` | Strong |
| Facilities room/history/import/export | `repo/apps/backend/src/routes/facilities/roomRoutes.js:24`, `repo/apps/backend/src/routes/facilities/importRoutes.js:5`, `repo/apps/backend/src/routes/facilities/auditRoutes.js:17` | `repo/apps/backend/test/facilitiesFlow.test.js:28`, `repo/apps/backend/test/facilitiesFlow.test.js:146`, `repo/apps/backend/test/facilitiesFlow.test.js:264` | Strong (with docs mismatch gap) |
| Community moderation/anti-spam | `repo/apps/backend/src/routes/community/contentRoutes.js:121`, `repo/apps/backend/src/routes/community/engagementRoutes.js:14`, `repo/apps/backend/src/routes/community/moderationRoutes.js:4` | `repo/apps/backend/test/moderationFlow.test.js:33`, `repo/apps/backend/test/socialRateLimit.test.js:37` | Strong |
| Search query/admin/trending | `repo/apps/backend/src/routes/search/queryRoutes.js:11`, `repo/apps/backend/src/routes/search/queryRoutes.js:102`, `repo/apps/backend/src/routes/search/adminRoutes.js:6`, `repo/apps/worker/src/start.js:205`, `repo/apps/worker/src/start.js:267` | `repo/apps/backend/test/searchFlow.test.js:29`, `repo/apps/backend/test/searchFlow.test.js:77`, `repo/apps/backend/test/adminSurfaceCoverage.test.js:153` | Strong |
| Asset upload/process/publish/access | `repo/apps/backend/src/routes/assets/uploadRoutes.js:9`, `repo/apps/backend/src/routes/assets/manageRoutes.js:6`, `repo/apps/backend/src/routes/assets/readRoutes.js:48`, `repo/apps/worker/src/start.js:246` | `repo/apps/backend/test/assetPipeline.test.js:35`, `repo/apps/backend/test/assetPipeline.test.js:74`, `repo/apps/backend/test/adminSurfaceCoverage.test.js:228`, `repo/apps/backend/test/mutationOperations.test.js:283` | Strong |
| Frontend role flows and live/smoke coverage | `repo/apps/web/src/App.svelte`, `repo/apps/web/src/components/RegistrationView.svelte`, `repo/apps/web/src/components/SecurityView.svelte:131` | `repo/apps/web/tests/live.integration.spec.js:150`, `repo/apps/web/tests/smoke.spec.js:34`, `repo/apps/web/tests/smoke.spec.js:84` | Strong (not runtime-validated in this audit) |

- Coverage gaps tied to open findings:
  - No explicit regression test found for whitespace-only team-name rejection (Finding #3).
  - No explicit regression test found asserting deduplicated `/registration/my` projection under multi-advisor bindings (Finding #4).
  - Delivery artifact tracking/authority consistency is not protected by tests and requires repository hygiene gates.

## 8. Final Coverage Judgment
- Final Coverage Judgment: Partial Pass
- Rationale:
  - Static test inventory and code-path coverage are broad and materially improved in security-critical areas.
  - Coverage does not eliminate the identified medium defects and cannot compensate for high-severity delivery hard-gate failures in tracked documentation artifacts.

## 9. Final Notes
- This audit is strictly static-only and makes no runtime correctness/performance claims.
- No code changes were made as part of this iteration.
- Iteration-5 high finding for mobile lookup ambiguity is now closed based on current code and test artifacts.
- Acceptance remains blocked by:
  - High: documentation/smoke artifact tracking hard-gate failure.
  - Medium: API spec contract drift, team-name validation gap, and `/registration/my` duplicate-row behavior.
