import { parse } from "csv-parse/sync";
import { query, withTx } from "../../db.js";
import { validateRoomCsvRow } from "../../validation/requestValidation.js";

export function registerFacilitiesImportRoutes(app) {
  app.post("/rooms/import", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      body: {
        type: "object",
        required: ["csvText"],
        properties: {
          csvText: { type: "string", minLength: 1 },
          mode: { type: "string", enum: ["partial_accept", "all_or_nothing"] }
        }
      }
    }
  }, async (request, reply) => {
    const { csvText, mode = "partial_accept" } = request.body || {};

    const records = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true
    });

    const job = await query(
      `INSERT INTO room_import_jobs(requested_by, mode, status, total_rows)
       VALUES ($1, $2, 'processing', $3)
       RETURNING *`,
      [request.currentUser.id, mode, records.length]
    );

    const jobId = job.rows[0].id;
    let successCount = 0;
    const errors = [];

    const parsedRows = records.map((row, index) => {
      const rowNumber = index + 2;
      const rowErrors = validateRoomCsvRow(row);
      return { rowNumber, row, rowErrors };
    });

    await withTx(async (client) => {
      for (const item of parsedRows) {
        const { rowNumber, row, rowErrors } = item;
        if (rowErrors.length > 0) {
          for (const err of rowErrors) {
            errors.push({ rowNumber, ...err, rawValue: row[err.field] || null });
            await client.query(
              `INSERT INTO room_import_errors(job_id, row_number, field_name, error_type, message, raw_value)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [jobId, rowNumber, err.field, err.type, err.message, row[err.field] || null]
            );
          }
        }
      }

      const validRows = parsedRows.filter((item) => item.rowErrors.length === 0);
      const rowsToApply = mode === "all_or_nothing" && errors.length > 0 ? [] : validRows;

      for (const item of rowsToApply) {
        const { rowNumber, row } = item;
        await client.query(
          `INSERT INTO rooms(building_code, floor_code, room_code, capacity, equipment, accessibility_notes, availability_tags)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (building_code, floor_code, room_code)
           DO UPDATE SET
             capacity = EXCLUDED.capacity,
             equipment = EXCLUDED.equipment,
             accessibility_notes = EXCLUDED.accessibility_notes,
             availability_tags = EXCLUDED.availability_tags,
             updated_at = now()`,
          [
            row.building_code,
            row.floor_code,
            row.room_code,
            Number(row.capacity),
            row.equipment || null,
            row.accessibility_notes || null,
            row.availability_tags ? row.availability_tags.split("|") : []
          ]
        );

        const roomId = await client.query(
          `SELECT id FROM rooms WHERE building_code = $1 AND floor_code = $2 AND room_code = $3`,
          [row.building_code, row.floor_code, row.room_code]
        );
        if (roomId.rowCount > 0) {
          await client.query(
            `INSERT INTO room_change_history(room_id, changed_by, change_payload)
             VALUES ($1, $2, $3::jsonb)`,
            [
              roomId.rows[0].id,
              request.currentUser.id,
              JSON.stringify({ action: "import_upsert", sourceJobId: jobId, rowNumber })
            ]
          );
        }

        successCount += 1;
      }

      const status = errors.length === 0 ? "completed" : mode === "all_or_nothing" ? "failed" : "completed_with_errors";
      await client.query(
        `UPDATE room_import_jobs
         SET status = $2,
             success_rows = $3,
             error_rows = $4,
             finished_at = now()
         WHERE id = $1`,
        [jobId, status, successCount, errors.length]
      );
    });

    return reply.send({ jobId, successCount, errorsCount: errors.length });
  });

  app.get("/rooms/import/:jobId", { preHandler: app.requireRoles(["facilities_admin"]) }, async (request) => {
    const job = await query("SELECT * FROM room_import_jobs WHERE id = $1", [request.params.jobId]);
    return { job: job.rows[0] || null };
  });

  app.get("/rooms/import/:jobId/errors", { preHandler: app.requireRoles(["facilities_admin"]) }, async (request) => {
    const rows = await query(
      `SELECT row_number, field_name, error_type, message, raw_value
       FROM room_import_errors
       WHERE job_id = $1
       ORDER BY row_number ASC`,
      [request.params.jobId]
    );
    return { items: rows.rows };
  });
}
