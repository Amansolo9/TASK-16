import test from "node:test";
import assert from "node:assert/strict";
import { hasAnyRole } from "../src/utils/rbac.js";
import { ROOM_HISTORY_ALLOWED_ROLES } from "../src/policies/facilitiesPolicy.js";

test("rbac helper authorizes privileged roles and blocks non-privileged", () => {
  assert.equal(hasAnyRole(["facilities_admin"], ["facilities_admin", "reviewer"]), true);
  assert.equal(hasAnyRole(["reviewer"], ["facilities_admin", "reviewer"]), true);
  assert.equal(hasAnyRole(["participant"], ["facilities_admin", "reviewer"]), false);
});

test("facilities history policy only allows privileged roles", () => {
  assert.deepEqual(ROOM_HISTORY_ALLOWED_ROLES, ["facilities_admin", "reviewer"]);
  assert.equal(hasAnyRole(["facilities_admin"], ROOM_HISTORY_ALLOWED_ROLES), true);
  assert.equal(hasAnyRole(["reviewer"], ROOM_HISTORY_ALLOWED_ROLES), true);
  assert.equal(hasAnyRole(["participant"], ROOM_HISTORY_ALLOWED_ROLES), false);
});
