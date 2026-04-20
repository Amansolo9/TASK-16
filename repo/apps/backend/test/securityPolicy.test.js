import test from "node:test";
import assert from "node:assert/strict";
import { evaluateSessionTimeValidity } from "../src/utils/securityPolicy.js";

test("rejects expired sessions", () => {
  const now = new Date("2026-03-30T12:00:00Z");
  const result = evaluateSessionTimeValidity({
    now,
    startsAt: "2026-03-30T10:00:00Z",
    endsAt: "2026-03-30T11:00:00Z",
    earlyCheckinMinutes: 60
  });

  assert.equal(result.valid, false);
  assert.equal(result.code, "SESSION_TIME_EXPIRED");
});

test("rejects too-early checkin when early window is configured", () => {
  const now = new Date("2026-03-30T08:00:00Z");
  const result = evaluateSessionTimeValidity({
    now,
    startsAt: "2026-03-30T10:00:00Z",
    endsAt: "2026-03-30T11:00:00Z",
    earlyCheckinMinutes: 30
  });

  assert.equal(result.valid, false);
  assert.equal(result.code, "EARLY_CHECKIN_NOT_ALLOWED");
});

test("accepts valid checkin during allowed window", () => {
  const now = new Date("2026-03-30T09:45:00Z");
  const result = evaluateSessionTimeValidity({
    now,
    startsAt: "2026-03-30T10:00:00Z",
    endsAt: "2026-03-30T11:00:00Z",
    earlyCheckinMinutes: 30
  });

  assert.equal(result.valid, true);
});
