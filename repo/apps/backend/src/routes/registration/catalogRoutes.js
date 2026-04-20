import { query } from "../../db.js";

export function registerRegistrationCatalogRoutes(app) {
  app.get("/catalog", { preHandler: app.requireAuth }, async (request) => {
    const textQuery = request.query?.query ? `%${String(request.query.query).trim()}%` : null;
    const values = [];
    const where = [];

    if (textQuery) {
      values.push(textQuery);
      where.push(`(c.title ILIKE $${values.length} OR c.code ILIKE $${values.length} OR r.room_code ILIKE $${values.length})`);
    }

    const sql = `
      SELECT s.id,
             s.class_id,
             s.room_id,
             s.starts_at,
             s.ends_at,
             s.seat_quota,
             c.code AS class_code,
             c.title AS class_title,
             c.description,
             c.building_code,
             c.registration_open_at,
             c.registration_close_at,
             r.floor_code,
             r.room_code,
             r.capacity,
             coalesce(rc.confirmed_count, 0) AS confirmed_count
      FROM sessions s
      JOIN classes c ON c.id = s.class_id
      LEFT JOIN rooms r ON r.id = s.room_id
      LEFT JOIN (
        SELECT session_id, sum(seats)::int AS confirmed_count
        FROM (
          SELECT session_id, count(*)::int AS seats
          FROM registrations
          WHERE status = 'confirmed'
          GROUP BY session_id
          UNION ALL
          SELECT tr.session_id, count(tm.user_id)::int AS seats
          FROM team_registrations tr
          JOIN team_members tm ON tm.team_id = tr.team_id
          WHERE tr.status = 'confirmed'
          GROUP BY tr.id, tr.session_id
        ) seat_rollup
        GROUP BY session_id
      ) rc ON rc.session_id = s.id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY s.starts_at ASC
    `;

    const rows = await query(sql, values);
    return { items: rows.rows };
  });

  app.get("/my", { preHandler: app.requireAuth }, async (request) => {
    const rows = await query(
      `SELECT *
       FROM (
         SELECT r.id,
                'individual'::text AS registration_type,
                NULL::uuid AS team_id,
                NULL::text AS team_name,
                r.status::text AS status,
                r.created_at,
                s.id AS session_id,
                s.starts_at,
                s.ends_at,
                c.code AS class_code,
                c.title AS class_title,
                c.building_code,
                abr.id AS advisor_request_id,
                abr.status::text AS advisor_status,
                abr.review_note
         FROM registrations r
         JOIN sessions s ON s.id = r.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN advisor_bind_requests abr ON abr.registration_id = r.id
         WHERE r.user_id = $1
         UNION ALL
         SELECT tr.id,
                'team'::text AS registration_type,
                tr.team_id,
                t.name AS team_name,
                tr.status::text AS status,
                tr.created_at,
                s.id AS session_id,
                s.starts_at,
                s.ends_at,
                c.code AS class_code,
                c.title AS class_title,
                c.building_code,
                tabr.id AS advisor_request_id,
                tabr.status::text AS advisor_status,
                tabr.review_note
         FROM team_registrations tr
         JOIN team_members tm ON tm.team_id = tr.team_id
         JOIN teams t ON t.id = tr.team_id
         JOIN sessions s ON s.id = tr.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN team_advisor_bind_requests tabr ON tabr.team_registration_id = tr.id
         WHERE tm.user_id = $1
       ) merged
       ORDER BY created_at DESC`,
      [request.currentUser.id]
    );
    return { items: rows.rows };
  });
}
