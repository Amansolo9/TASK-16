import { query } from "../../db.js";
import { createBodyLowercaseNormalizer, createDistinctBodyFieldsGuard } from "../../validation/requestValidation.js";
import { uuidIdParamSchema } from "../../validation/routeSchemas.js";

export function registerSearchAdminRoutes(app) {
  app.get("/admin/synonyms", { preHandler: app.requireRoles(["facilities_admin"]) }, async () => {
    const rows = await query(
      `SELECT id, source_term, synonym_term, created_by, updated_by, created_at, updated_at
       FROM synonyms
       ORDER BY updated_at DESC`
    );
    return { items: rows.rows };
  });

  app.post("/admin/synonyms", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [
      createBodyLowercaseNormalizer(["sourceTerm", "synonymTerm"]),
      createDistinctBodyFieldsGuard("sourceTerm", "synonymTerm", "INVALID_SYNONYM_PAIR")
    ],
    schema: {
      body: {
        type: "object",
        required: ["sourceTerm", "synonymTerm"],
        properties: {
          sourceTerm: { type: "string", minLength: 1, pattern: "\\S" },
          synonymTerm: { type: "string", minLength: 1, pattern: "\\S" }
        }
      }
    }
  }, async (request, reply) => {
    const { sourceTerm, synonymTerm } = request.body;

    try {
      const row = await query(
        `INSERT INTO synonyms(source_term, synonym_term, created_by, updated_by)
         VALUES ($1, $2, $3, $3)
         RETURNING id, source_term, synonym_term, created_by, updated_by, created_at, updated_at`,
        [sourceTerm, synonymTerm, request.currentUser.id]
      );
      return { item: row.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_SYNONYM_PAIR" });
      throw error;
    }
  });

  app.put("/admin/synonyms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [
      createBodyLowercaseNormalizer(["sourceTerm", "synonymTerm"]),
      createDistinctBodyFieldsGuard("sourceTerm", "synonymTerm", "INVALID_SYNONYM_PAIR")
    ],
    schema: {
      params: uuidIdParamSchema,
      body: {
        type: "object",
        required: ["sourceTerm", "synonymTerm"],
        properties: {
          sourceTerm: { type: "string", minLength: 1, pattern: "\\S" },
          synonymTerm: { type: "string", minLength: 1, pattern: "\\S" }
        }
      }
    }
  }, async (request, reply) => {
    const { sourceTerm, synonymTerm } = request.body;

    try {
      const updated = await query(
        `UPDATE synonyms
         SET source_term = $2, synonym_term = $3, updated_by = $4, updated_at = now()
         WHERE id = $1
         RETURNING id, source_term, synonym_term, created_by, updated_by, created_at, updated_at`,
        [request.params.id, sourceTerm, synonymTerm, request.currentUser.id]
      );
      if (updated.rowCount === 0) return reply.code(404).send({ error: "SYNONYM_NOT_FOUND" });
      return { item: updated.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_SYNONYM_PAIR" });
      throw error;
    }
  });

  app.delete("/admin/synonyms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const deleted = await query("DELETE FROM synonyms WHERE id = $1 RETURNING id", [request.params.id]);
    if (deleted.rowCount === 0) return reply.code(404).send({ error: "SYNONYM_NOT_FOUND" });
    return { ok: true };
  });

  app.get("/admin/dictionary-terms", { preHandler: app.requireRoles(["facilities_admin"]) }, async () => {
    const rows = await query(
      `SELECT id, term, created_by, updated_by, created_at, updated_at
       FROM dictionary_terms
       ORDER BY updated_at DESC`
    );
    return { items: rows.rows };
  });

  app.post("/admin/dictionary-terms", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createBodyLowercaseNormalizer(["term"])],
    schema: {
      body: {
        type: "object",
        required: ["term"],
        properties: { term: { type: "string", minLength: 1, pattern: "\\S" } }
      }
    }
  }, async (request, reply) => {
    const { term } = request.body;

    try {
      const row = await query(
        `INSERT INTO dictionary_terms(term, created_by, updated_by)
         VALUES ($1, $2, $2)
         RETURNING id, term, created_by, updated_by, created_at, updated_at`,
        [term, request.currentUser.id]
      );
      return { item: row.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_DICTIONARY_TERM" });
      throw error;
    }
  });

  app.put("/admin/dictionary-terms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createBodyLowercaseNormalizer(["term"])],
    schema: {
      params: uuidIdParamSchema,
      body: {
        type: "object",
        required: ["term"],
        properties: { term: { type: "string", minLength: 1, pattern: "\\S" } }
      }
    }
  }, async (request, reply) => {
    const { term } = request.body;

    try {
      const updated = await query(
        `UPDATE dictionary_terms
         SET term = $2, updated_by = $3, updated_at = now()
         WHERE id = $1
         RETURNING id, term, created_by, updated_by, created_at, updated_at`,
        [request.params.id, term, request.currentUser.id]
      );
      if (updated.rowCount === 0) return reply.code(404).send({ error: "DICTIONARY_TERM_NOT_FOUND" });
      return { item: updated.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_DICTIONARY_TERM" });
      throw error;
    }
  });

  app.delete("/admin/dictionary-terms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const deleted = await query("DELETE FROM dictionary_terms WHERE id = $1 RETURNING id", [request.params.id]);
    if (deleted.rowCount === 0) return reply.code(404).send({ error: "DICTIONARY_TERM_NOT_FOUND" });
    return { ok: true };
  });

  app.get("/admin/sensitive-terms", { preHandler: app.requireRoles(["facilities_admin"]) }, async () => {
    const rows = await query(
      `SELECT id, term, match_mode, severity, is_active, updated_by, updated_at
       FROM sensitive_terms
       ORDER BY updated_at DESC`
    );
    return { items: rows.rows };
  });

  app.post("/admin/sensitive-terms", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createBodyLowercaseNormalizer(["term", "matchMode", "severity"])],
    schema: {
      body: {
        type: "object",
        required: ["term"],
        properties: {
          term: { type: "string", minLength: 1, pattern: "\\S" },
          matchMode: { type: "string", enum: ["contains", "exact"] },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          isActive: { type: "boolean" }
        }
      }
    }
  }, async (request, reply) => {
    const { term, matchMode, severity, isActive } = request.body || {};
    try {
      const row = await query(
        `INSERT INTO sensitive_terms(term, match_mode, severity, is_active, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         RETURNING id, term, match_mode, severity, is_active, updated_by, updated_at`,
        [term, matchMode || "contains", severity || "high", isActive ?? true, request.currentUser.id]
      );
      return { item: row.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_SENSITIVE_TERM" });
      throw error;
    }
  });

  app.put("/admin/sensitive-terms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createBodyLowercaseNormalizer(["term", "matchMode", "severity"])],
    schema: {
      params: uuidIdParamSchema,
      body: {
        type: "object",
        required: ["term"],
        properties: {
          term: { type: "string", minLength: 1, pattern: "\\S" },
          matchMode: { type: "string", enum: ["contains", "exact"] },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          isActive: { type: "boolean" }
        }
      }
    }
  }, async (request, reply) => {
    const { term, matchMode, severity, isActive } = request.body || {};
    try {
      const updated = await query(
        `UPDATE sensitive_terms
         SET term = $2,
             match_mode = coalesce($3, match_mode),
             severity = coalesce($4, severity),
             is_active = coalesce($5, is_active),
             updated_by = $6,
             updated_at = now()
         WHERE id = $1
         RETURNING id, term, match_mode, severity, is_active, updated_by, updated_at`,
        [request.params.id, term, matchMode || null, severity || null, isActive ?? null, request.currentUser.id]
      );
      if (updated.rowCount === 0) return reply.code(404).send({ error: "SENSITIVE_TERM_NOT_FOUND" });
      return { item: updated.rows[0] };
    } catch (error) {
      if (error.code === "23505") return reply.code(409).send({ error: "DUPLICATE_SENSITIVE_TERM" });
      throw error;
    }
  });

  app.delete("/admin/sensitive-terms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const deleted = await query("DELETE FROM sensitive_terms WHERE id = $1 RETURNING id", [request.params.id]);
    if (deleted.rowCount === 0) return reply.code(404).send({ error: "SENSITIVE_TERM_NOT_FOUND" });
    return { ok: true };
  });
}
