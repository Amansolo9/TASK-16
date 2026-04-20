import { query } from "../../db.js";
import { ROOM_HISTORY_ALLOWED_ROLES } from "../../policies/facilitiesPolicy.js";

export function registerFacilitiesAuditRoutes(app) {
  app.get("/rooms/:id/history", { preHandler: app.requireRoles(ROOM_HISTORY_ALLOWED_ROLES) }, async (request) => {
    const rows = await query(
      `SELECT h.id, h.changed_at, h.changed_by, h.change_payload, u.display_name AS changed_by_name
       FROM room_change_history h
       LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.room_id = $1
       ORDER BY h.changed_at DESC`,
      [request.params.id]
    );
    return { items: rows.rows };
  });

  app.get("/rooms/export", { preHandler: app.requireRoles(["facilities_admin"]) }, async (_request, reply) => {
    const rows = await query(
      `SELECT building_code, floor_code, room_code, capacity,
              coalesce(equipment, '') AS equipment,
              coalesce(accessibility_notes, '') AS accessibility_notes,
              array_to_string(availability_tags, '|') AS availability_tags
       FROM rooms
       ORDER BY building_code, floor_code, room_code`
    );

    const header = "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags";
    const body = rows.rows.map((row) => [
      row.building_code,
      row.floor_code,
      row.room_code,
      row.capacity,
      row.equipment,
      row.accessibility_notes,
      row.availability_tags
    ].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");

    reply.header("content-type", "text/csv");
    reply.header("content-disposition", "attachment; filename=rooms_export.csv");
    return `${header}\n${body}`;
  });
}
