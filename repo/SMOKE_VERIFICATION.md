# Smoke Verification

This document describes the deterministic verification workflow for the Continuum Learning Center Platform after `docker-compose up`.

All commands assume the default compose profile with `ENABLE_DEMO_SEED=true` for the demo-credentials flow. For production profiles (`ENABLE_DEMO_SEED=false`), only the API-level smoke section applies.

## 1. Stack readiness

After `docker-compose up`:

```bash
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/config/public
```

Expected:

- `/health` returns `{ "status": "ok" }` with HTTP 200 within 2 seconds of compose readiness.
- `/config/public` returns a JSON object listing public configuration values (asset prefix, CORS policy, etc.).

## 2. API smoke (no auth)

```bash
curl -fsS -X POST http://localhost:3000/registration/eligibility-check \
  -H 'content-type: application/json' \
  -H 'origin: http://localhost:5173' \
  --data '{"targetType":"individual","sessionId":"00000000-0000-0000-0000-000000000000"}'
```

Expected: HTTP 401 (`AUTH_REQUIRED`) proving the auth guard is wired.

## 3. API smoke (authenticated)

```bash
# Save cookies
COOKIE_JAR=$(mktemp)

curl -fsS -c "$COOKIE_JAR" -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -H 'origin: http://localhost:5173' \
  --data '{"username":"admin","password":"adminpass1234"}'

curl -fsS -b "$COOKIE_JAR" \
  -H 'origin: http://localhost:5173' \
  http://localhost:3000/auth/me

curl -fsS -b "$COOKIE_JAR" \
  -H 'origin: http://localhost:5173' \
  http://localhost:3000/facilities/rooms

curl -fsS -b "$COOKIE_JAR" \
  -H 'origin: http://localhost:5173' \
  http://localhost:3000/registration/catalog
```

Expected:

- `POST /auth/login` returns HTTP 200 + `Set-Cookie: session=...`
- `GET /auth/me` returns the signed-in user with role array including `facilities_admin` and `staff`.
- `GET /facilities/rooms` returns an array of seeded rooms.
- `GET /registration/catalog` returns a non-empty array of class/session items.

## 4. UI acceptance flow

1. Open `http://localhost:5173` in a browser.
2. Login as `admin` (password from the credential matrix below).
3. Verify the top-nav shows `Dashboard`, `Registration`, `Facilities`, `Security`, `Community`, `Accounts`, `Assets`.
4. Navigate to `Facilities` -> verify at least 3 rooms are listed.
5. Navigate to `Registration` -> verify the seeded class `Robotics Fundamentals` appears in catalog.
6. Log out. Log in as `participant1` -> verify dashboard shows participant-scoped registrations only and admin-only tabs are hidden.
7. Log out. Log in as `moderator1` -> verify `Community` -> `Moderation Queue` is visible.

If any of steps 1-7 fail, verification fails; triage via backend logs (`docker compose logs api`) and browser DevTools Network tab.

## 5. Demo credentials (development/demo only)

These credentials are seeded only when `ENABLE_DEMO_SEED=true`. They are **not** logged by the seed process and must never be used in production.

| Username       | Password           | Roles                      |
| -------------- | ------------------ | -------------------------- |
| `admin`        | `adminpass1234`    | facilities_admin, staff    |
| `participant1` | `continuum12345`   | participant                |
| `participant2` | `continuum12345`   | participant                |
| `staff1`       | `continuum12345`   | staff, reviewer            |
| `reviewer1`    | `continuum12345`   | reviewer                   |
| `security1`    | `continuum12345`   | security_officer           |
| `facilities1` | `continuum12345`   | facilities_admin           |
| `moderator1`   | `continuum12345`   | moderator                  |
| `advisor1`     | `continuum12345`   | staff, reviewer            |

Passwords above are development defaults. Production deployments must disable demo seeding and use real credentials provisioned by facilities admins.

## 6. Negative verification

- Attempt state-changing request without origin header:
  ```bash
  curl -i -X POST http://localhost:3000/auth/login \
    -H 'content-type: application/json' \
    --data '{"username":"admin","password":"adminpass1234"}'
  ```
  Expected: HTTP 403 `CSRF_ORIGIN_REJECTED`.

- Attempt access to admin-only route as participant:
  ```bash
  # after logging in as participant1 and saving cookie
  curl -i -b "$COOKIE_JAR" -H 'origin: http://localhost:5173' \
    http://localhost:3000/auth/admin/pending-users
  ```
  Expected: HTTP 403 `FORBIDDEN`.

## 7. Verification checklist

- [ ] `/health` returns 200.
- [ ] `/config/public` returns 200.
- [ ] Demo login succeeds for each role listed above.
- [ ] Role-gated routes return 403 for non-privileged users.
- [ ] CSRF origin rejection triggers for requests lacking the allowlisted origin.
- [ ] UI acceptance steps 1-7 pass in the browser.

Test execution across the whole stack:

```bash
./run_tests.sh
```

All containerized test suites must pass.
