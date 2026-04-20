import test from "node:test";
import assert from "node:assert/strict";
import {
  authHeaders,
  buildTestApp,
  createClassAndSession,
  createUser,
  dbQuery,
  ensureBaseRoles,
  login,
  resetDatabase
} from "./helpers/integration.js";

let app;

test.before(async () => {
  app = await buildTestApp();
});

test.beforeEach(async () => {
  await resetDatabase();
  await ensureBaseRoles();
});

test.after(async () => {
  await app.close();
});

test("search query expands synonyms and records suggestions", async () => {
  const userId = await createUser({ username: "search-user", displayName: "Search User", roles: ["participant"] });
  await createClassAndSession({ title: "Robotics Automation Foundations", code: "CLS-SEARCH-ROBO" });

  await dbQuery(
    `INSERT INTO synonyms(source_term, synonym_term, created_by, updated_by)
     VALUES ('robotics', 'automation', $1, $1)`,
    [userId]
  );

  const loginRes = await login(app, { username: "search-user", password: "password123456" });
  const queryRes = await app.inject({
    method: "GET",
    url: "/search/query?q=automation",
    headers: authHeaders(loginRes.cookie)
  });

  assert.equal(queryRes.statusCode, 200);
  assert.equal(queryRes.json().expandedTerms.includes("robotics"), true);
  assert.equal(queryRes.json().items.length > 0, true);

  const suggestions = await app.inject({ method: "GET", url: "/search/suggestions", headers: authHeaders(loginRes.cookie) });
  assert.equal(suggestions.statusCode, 200);
  assert.equal(suggestions.json().items[0].query_text, "automation");
});

test("search returns spelling suggestions and fallback candidate results", async () => {
  const userId = await createUser({ username: "spell-user", displayName: "Spell User", roles: ["participant"] });
  await dbQuery(
    `INSERT INTO dictionary_terms(term, created_by, updated_by)
     VALUES ('automation', $1, $1)`,
    [userId]
  );
  await createClassAndSession({ title: "Automtion Automation Basics", code: "CLS-SEARCH-AUTO" });

  const loginRes = await login(app, { username: "spell-user", password: "password123456" });
  const queryRes = await app.inject({
    method: "GET",
    url: "/search/query?q=automtion",
    headers: authHeaders(loginRes.cookie)
  });

  assert.equal(queryRes.statusCode, 200);
  assert.equal(queryRes.json().spellingSuggestions.length > 0, true);
  assert.equal(queryRes.json().spellingSuggestions[0].candidates.includes("automation"), true);
  assert.equal(queryRes.json().items.length > 0, true);
});

test("trending endpoint uses precomputed daily rows then fallback tokens", async () => {
  await createUser({ username: "trend-user", displayName: "Trend User", roles: ["participant"] });
  const loginRes = await login(app, { username: "trend-user", password: "password123456" });

  const today = new Date().toISOString().slice(0, 10);
  await dbQuery(
    `INSERT INTO trending_keywords_daily(trend_date, keyword, score)
     VALUES ($1::date, 'precomputed', 100)`,
    [today]
  );

  const precomputed = await app.inject({
    method: "GET",
    url: `/search/trending?date=${today}`,
    headers: authHeaders(loginRes.cookie)
  });
  assert.equal(precomputed.statusCode, 200);
  assert.equal(precomputed.json().items[0].keyword, "precomputed");

  await dbQuery("DELETE FROM trending_keywords_daily WHERE trend_date = $1::date", [today]);
  await app.inject({ method: "GET", url: "/search/query?q=robotics robotics innovation", headers: authHeaders(loginRes.cookie) });

  const fallback = await app.inject({ method: "GET", url: "/search/trending", headers: authHeaders(loginRes.cookie) });
  assert.equal(fallback.statusCode, 200);
  assert.equal(fallback.json().items.some((item) => item.keyword === "robotics"), true);
});
