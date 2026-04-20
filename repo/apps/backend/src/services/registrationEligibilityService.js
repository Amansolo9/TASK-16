import { query } from "../db.js";

function overlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

export function normalizeType(targetType) {
  return targetType === "team" ? "team" : "individual";
}

export function statusFromReasonCodes(reasonCodes = []) {
  const codes = new Set(reasonCodes);
  if (
    codes.has("MISSING_SESSION_ID") ||
    codes.has("TEAM_ID_REQUIRED") ||
    codes.has("TEAM_HAS_NO_MEMBERS") ||
    codes.has("ADVISOR_ROLE_REQUIRED")
  ) {
    return 400;
  }
  if (codes.has("TEAM_UNAUTHORIZED_ACTOR")) {
    return 403;
  }
  if (codes.has("SESSION_NOT_FOUND") || codes.has("TEAM_NOT_FOUND")) {
    return 404;
  }
  return 409;
}

export async function isAdvisorCapable(userId) {
  const roles = await query(
    `SELECT 1
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1
       AND r.role_key IN ('staff', 'reviewer')
     LIMIT 1`,
    [userId]
  );
  return roles.rowCount > 0;
}

export async function isTeamMember(teamId, userId) {
  const membership = await query(
    `SELECT 1
     FROM team_members
     WHERE team_id = $1 AND user_id = $2
     LIMIT 1`,
    [teamId, userId]
  );
  return membership.rowCount > 0;
}

export async function isTeamOwnerOrManager(teamId, userId) {
  const membership = await query(
    `SELECT role
     FROM team_members
     WHERE team_id = $1 AND user_id = $2
     LIMIT 1`,
    [teamId, userId]
  );
  return membership.rowCount > 0 && ["owner", "manager"].includes(membership.rows[0].role);
}

async function getSessionMeta(sessionId) {
  const targetResult = await query(
    `SELECT s.id,
            s.class_id,
            s.starts_at,
            s.ends_at,
            s.seat_quota,
            c.registration_open_at,
            c.registration_close_at
     FROM sessions s
     JOIN classes c ON c.id = s.class_id
     WHERE s.id = $1`,
    [sessionId]
  );

  if (targetResult.rowCount === 0) {
    return null;
  }
  return targetResult.rows[0];
}

async function countOccupiedSeats(sessionId) {
  const seatCount = await query(
    `SELECT (
        coalesce((SELECT count(*)::int FROM registrations WHERE session_id = $1 AND status IN ('pending_advisor', 'confirmed')), 0)
        +
        coalesce((
          SELECT sum(team_size)::int
          FROM (
            SELECT tr.id,
                   count(tm.user_id)::int AS team_size
            FROM team_registrations tr
            JOIN team_members tm ON tm.team_id = tr.team_id
            WHERE tr.session_id = $1
              AND tr.status IN ('pending_advisor', 'confirmed')
            GROUP BY tr.id
          ) sized
        ), 0)
      ) AS used_seats`,
    [sessionId]
  );

  return seatCount.rows[0].used_seats;
}

async function evaluateIndividualEligibility({ userId, sessionId, advisorId }) {
  const reasonCodes = [];
  if (!sessionId) {
    return { eligible: false, reasonCodes: ["MISSING_SESSION_ID"] };
  }

  const target = await getSessionMeta(sessionId);
  if (!target) {
    return { eligible: false, reasonCodes: ["SESSION_NOT_FOUND"] };
  }

  const now = new Date();
  if (now < new Date(target.registration_open_at)) {
    reasonCodes.push("WINDOW_NOT_OPEN");
  }
  if (now > new Date(target.registration_close_at)) {
    reasonCodes.push("WINDOW_CLOSED");
  }

  const usedSeats = await countOccupiedSeats(sessionId);
  if (usedSeats >= target.seat_quota) {
    reasonCodes.push("SEAT_QUOTA_REACHED");
  }

  const duplicate = await query(
    `SELECT 1
     FROM registrations
     WHERE user_id = $1 AND session_id = $2 AND status IN ('pending_advisor', 'confirmed')`,
    [userId, sessionId]
  );
  if (duplicate.rowCount > 0) {
    reasonCodes.push("DUPLICATE_REGISTRATION");
  }

  const teamDuplicate = await query(
    `SELECT 1
     FROM team_registrations tr
     JOIN team_members tm ON tm.team_id = tr.team_id
     WHERE tm.user_id = $1
       AND tr.session_id = $2
       AND tr.status IN ('pending_advisor', 'confirmed')
     LIMIT 1`,
    [userId, sessionId]
  );
  if (teamDuplicate.rowCount > 0) {
    reasonCodes.push("DUPLICATE_REGISTRATION");
  }

  const existing = await query(
    `SELECT s.starts_at, s.ends_at
     FROM registrations r
     JOIN sessions s ON s.id = r.session_id
     WHERE r.user_id = $1
       AND r.status IN ('pending_advisor', 'confirmed')
     UNION ALL
     SELECT s.starts_at, s.ends_at
     FROM team_registrations tr
     JOIN team_members tm ON tm.team_id = tr.team_id
     JOIN sessions s ON s.id = tr.session_id
     WHERE tm.user_id = $1
       AND tr.status IN ('pending_advisor', 'confirmed')`,
    [userId]
  );

  for (const row of existing.rows) {
    if (overlap(new Date(target.starts_at), new Date(target.ends_at), new Date(row.starts_at), new Date(row.ends_at))) {
      reasonCodes.push("OVERLAPPING_SESSION");
      break;
    }
  }

  if (advisorId) {
    const capable = await isAdvisorCapable(advisorId);
    if (!capable) {
      reasonCodes.push("ADVISOR_ROLE_REQUIRED");
    }
  }

  return {
    eligible: reasonCodes.length === 0,
    reasonCodes
  };
}

async function getTeamContext(teamId, actorUserId) {
  const team = await query("SELECT id, name FROM teams WHERE id = $1", [teamId]);
  if (team.rowCount === 0) {
    return { error: "TEAM_NOT_FOUND" };
  }

  const actorMembership = await query(
    `SELECT role
     FROM team_members
     WHERE team_id = $1 AND user_id = $2`,
    [teamId, actorUserId]
  );

  if (actorMembership.rowCount === 0 || !["owner", "manager"].includes(actorMembership.rows[0].role)) {
    return { error: "TEAM_UNAUTHORIZED_ACTOR" };
  }

  const members = await query(
    `SELECT user_id
     FROM team_members
     WHERE team_id = $1`,
    [teamId]
  );

  if (members.rowCount === 0) {
    return { error: "TEAM_HAS_NO_MEMBERS" };
  }

  return {
    team: team.rows[0],
    memberIds: members.rows.map((row) => row.user_id)
  };
}

async function evaluateTeamEligibility({ actorUserId, teamId, sessionId, advisorId }) {
  const reasonCodes = [];

  if (!sessionId) {
    return { eligible: false, reasonCodes: ["MISSING_SESSION_ID"] };
  }
  if (!teamId) {
    return { eligible: false, reasonCodes: ["TEAM_ID_REQUIRED"] };
  }

  const teamContext = await getTeamContext(teamId, actorUserId);
  if (teamContext.error) {
    return { eligible: false, reasonCodes: [teamContext.error] };
  }

  const target = await getSessionMeta(sessionId);
  if (!target) {
    return { eligible: false, reasonCodes: ["SESSION_NOT_FOUND"] };
  }

  const now = new Date();
  if (now < new Date(target.registration_open_at)) {
    reasonCodes.push("WINDOW_NOT_OPEN");
  }
  if (now > new Date(target.registration_close_at)) {
    reasonCodes.push("WINDOW_CLOSED");
  }

  const teamDuplicate = await query(
    `SELECT 1
     FROM team_registrations
     WHERE team_id = $1
       AND session_id = $2
       AND status IN ('pending_advisor', 'confirmed')
     LIMIT 1`,
    [teamId, sessionId]
  );
  if (teamDuplicate.rowCount > 0) {
    reasonCodes.push("TEAM_DUPLICATE_REGISTRATION");
  }

  const usedSeats = await countOccupiedSeats(sessionId);
  const requestedSeats = teamContext.memberIds.length;
  if (usedSeats + requestedSeats > target.seat_quota) {
    reasonCodes.push("TEAM_SEAT_QUOTA_REACHED");
  }

  const memberDuplicate = await query(
    `SELECT 1
     FROM registrations r
     WHERE r.user_id = ANY($1::uuid[])
       AND r.session_id = $2
       AND r.status IN ('pending_advisor', 'confirmed')
     LIMIT 1`,
    [teamContext.memberIds, sessionId]
  );
  if (memberDuplicate.rowCount > 0) {
    reasonCodes.push("TEAM_MEMBER_ALREADY_REGISTERED");
  }

  const memberTeamDuplicate = await query(
    `SELECT 1
     FROM team_registrations tr
     JOIN team_members tm ON tm.team_id = tr.team_id
     WHERE tm.user_id = ANY($1::uuid[])
       AND tr.session_id = $2
       AND tr.status IN ('pending_advisor', 'confirmed')
       AND tr.team_id <> $3
     LIMIT 1`,
    [teamContext.memberIds, sessionId, teamId]
  );
  if (memberTeamDuplicate.rowCount > 0) {
    reasonCodes.push("TEAM_MEMBER_ALREADY_REGISTERED");
  }

  const overlaps = await query(
    `WITH existing AS (
       SELECT r.user_id, s.starts_at, s.ends_at
       FROM registrations r
       JOIN sessions s ON s.id = r.session_id
       WHERE r.user_id = ANY($1::uuid[])
         AND r.status IN ('pending_advisor', 'confirmed')
       UNION ALL
       SELECT tm.user_id, s.starts_at, s.ends_at
       FROM team_registrations tr
       JOIN team_members tm ON tm.team_id = tr.team_id
       JOIN sessions s ON s.id = tr.session_id
       WHERE tm.user_id = ANY($1::uuid[])
         AND tr.status IN ('pending_advisor', 'confirmed')
     )
     SELECT 1
     FROM existing
     WHERE starts_at < $3::timestamptz
       AND $2::timestamptz < ends_at
     LIMIT 1`,
    [teamContext.memberIds, target.starts_at, target.ends_at]
  );
  if (overlaps.rowCount > 0) {
    reasonCodes.push("TEAM_OVERLAPPING_SESSION");
  }

  if (advisorId) {
    const capable = await isAdvisorCapable(advisorId);
    if (!capable) {
      reasonCodes.push("ADVISOR_ROLE_REQUIRED");
    }
  }

  return {
    eligible: reasonCodes.length === 0,
    reasonCodes
  };
}

export async function evaluateEligibility({ userId, targetType, sessionId, teamId, advisorId }) {
  if (normalizeType(targetType) === "team") {
    return evaluateTeamEligibility({ actorUserId: userId, teamId, sessionId, advisorId });
  }
  return evaluateIndividualEligibility({ userId, sessionId, advisorId });
}
