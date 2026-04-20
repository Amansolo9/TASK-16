import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTerm, validateDictionaryTerm, validateSynonymPair } from "../src/utils/searchAdmin.js";

test("normalizes terms to trimmed lowercase", () => {
  assert.equal(normalizeTerm("  Robotics  "), "robotics");
});

test("validates synonym pair constraints", () => {
  const same = validateSynonymPair("robotics", "robotics");
  assert.equal(same.valid, false);
  assert.equal(same.code, "INVALID_SYNONYM_PAIR");

  const good = validateSynonymPair("Robotics", "Automation");
  assert.equal(good.valid, true);
  assert.equal(good.source, "robotics");
  assert.equal(good.synonym, "automation");
});

test("validates dictionary term required", () => {
  const missing = validateDictionaryTerm("   ");
  assert.equal(missing.valid, false);
  assert.equal(missing.code, "TERM_REQUIRED");
});
