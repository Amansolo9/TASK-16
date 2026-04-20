import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicAssetUrl, normalizeRelativeAssetPath } from "../src/utils/assets.js";

test("normalizes relative asset paths", () => {
  assert.equal(normalizeRelativeAssetPath("\\derived\\file name.jpg"), "derived/file name.jpg");
  assert.equal(normalizeRelativeAssetPath("/original/a.png"), "original/a.png");
});

test("builds encoded public asset URL", () => {
  const url = buildPublicAssetUrl("/local-assets/", "derived/my file.jpg");
  assert.equal(url, "/local-assets/derived/my%20file.jpg");
});
