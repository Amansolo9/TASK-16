import { query } from "../../db.js";

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/[^a-z0-9]/g, ""))
    .filter((token) => token.length > 1);
}

async function expandWithSynonyms(terms) {
  if (!terms.length) return [];

  const mapped = await query(
    `SELECT source_term, synonym_term
     FROM synonyms
     WHERE source_term = ANY($1::text[])
        OR synonym_term = ANY($1::text[])`,
    [terms]
  );

  const expanded = new Set(terms);
  for (const row of mapped.rows) {
    expanded.add(row.source_term.toLowerCase());
    expanded.add(row.synonym_term.toLowerCase());
  }
  return Array.from(expanded);
}

async function spellingSuggestions(terms) {
  const suggestions = [];
  for (const term of terms) {
    const exact = await query("SELECT 1 FROM dictionary_terms WHERE term = $1 LIMIT 1", [term]);
    if (exact.rowCount > 0) continue;

    const candidates = await query(
      `SELECT term, similarity(term, $1) AS score
       FROM dictionary_terms
       WHERE similarity(term, $1) > 0.28
       ORDER BY score DESC
       LIMIT 3`,
      [term]
    );

    if (candidates.rowCount > 0) {
      suggestions.push({ term, candidates: candidates.rows.map((row) => row.term) });
    }
  }
  return suggestions;
}

async function upsertSearchSuggestion(rawQuery) {
  await query(
    `INSERT INTO search_suggestions(query_text, use_count, updated_at)
     VALUES ($1, 1, now())
     ON CONFLICT (query_text)
     DO UPDATE SET use_count = search_suggestions.use_count + 1, updated_at = now()`,
    [rawQuery]
  );
}

export function registerSearchQueryRoutes(app) {
  app.get("/query", { preHandler: app.requireAuth }, async (request) => {
    const rawQuery = String(request.query.q || "").trim();
    if (!rawQuery) {
      return { items: [], expandedTerms: [], spellingSuggestions: [] };
    }

    const baseTerms = tokenize(rawQuery);
    const expandedTerms = await expandWithSynonyms(baseTerms);
    const spelling = await spellingSuggestions(baseTerms);
    const fallbackTerms = spelling.flatMap((item) => item.candidates.slice(0, 1));
    const effectiveTerms = Array.from(new Set([...expandedTerms, ...fallbackTerms]));
    const finalQuery = effectiveTerms.join(" ") || rawQuery;

    await query("INSERT INTO search_queries(user_id, query_text) VALUES ($1, $2)", [request.currentUser.id, rawQuery]);
    await upsertSearchSuggestion(rawQuery);

    const result = await query(
      `SELECT source_type, source_id, title, snippet,
              ts_rank(search_vector, plainto_tsquery('english', $1)) AS rank
       FROM search_documents
       WHERE search_vector @@ plainto_tsquery('english', $1)
       ORDER BY rank DESC
       LIMIT 20`,
      [finalQuery]
    );

    return { items: result.rows, expandedTerms: effectiveTerms, spellingSuggestions: spelling };
  });

  app.get("/suggestions", { preHandler: app.requireAuth }, async () => {
    const rows = await query(
      `SELECT query_text, use_count AS uses
       FROM search_suggestions
       ORDER BY updated_at DESC, use_count DESC
       LIMIT 10`
    );
    return { items: rows.rows };
  });

  app.get("/trending", { preHandler: app.requireAuth }, async (request) => {
    const date = request.query?.date || null;
    const rows = await query(
      `SELECT trend_date, keyword, score
       FROM trending_keywords_daily
       WHERE trend_date = coalesce($1::date, current_date)
       ORDER BY score DESC, keyword ASC
       LIMIT 30`,
      [date]
    );

    if (rows.rowCount > 0) {
      return { items: rows.rows };
    }

    const fallback = await query(
      `WITH tokens AS (
         SELECT lower(regexp_replace(token, '[^a-z0-9]', '', 'g')) AS keyword
         FROM search_queries,
              unnest(regexp_split_to_array(query_text, '\\s+')) AS token
         WHERE created_at >= now() - interval '1 day'
       )
       SELECT current_date AS trend_date, keyword, count(*)::numeric AS score
       FROM tokens
       WHERE length(keyword) > 1
       GROUP BY keyword
       ORDER BY score DESC, keyword ASC
       LIMIT 30`
    );

    return { items: fallback.rows };
  });
}
