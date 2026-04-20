import argon2 from "argon2";
import { config } from "./config.js";
import { query, withTx } from "./db.js";

const roleKeys = [
  "staff",
  "participant",
  "reviewer",
  "security_officer",
  "facilities_admin",
  "moderator"
];

async function upsertUser({ username, displayName, mobile, badgeCode, password, roles }) {
  const existing = await query("SELECT id FROM users WHERE username = $1", [username]);
  let userId;

  if (existing.rowCount === 0) {
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: config.hashPolicy.memoryCost,
      timeCost: config.hashPolicy.timeCost,
      parallelism: config.hashPolicy.parallelism
    });

    const inserted = await query(
      `INSERT INTO users(
        username,
        password_hash,
        password_algo,
        password_params_version,
        display_name,
        mobile_encrypted,
        badge_code,
        account_status,
        approved_at,
        password_set_at
      ) VALUES (
        $1, $2, 'argon2id', $3, $4, pgp_sym_encrypt($5, $6), $7, 'active', now(), now()
      ) RETURNING id`,
      [username, passwordHash, config.hashPolicy.version, displayName, mobile, config.encryptionKey, badgeCode]
    );
    userId = inserted.rows[0].id;
  } else {
    userId = existing.rows[0].id;
    await query(
      `UPDATE users
       SET display_name = $2,
           mobile_encrypted = pgp_sym_encrypt($3, $4),
           badge_code = $5,
           account_status = 'active',
           rejection_reason = NULL,
           approved_at = coalesce(approved_at, now()),
           updated_at = now()
       WHERE id = $1`,
      [userId, displayName, mobile, config.encryptionKey, badgeCode]
    );
  }

  for (const roleKey of roles) {
    const role = await query("SELECT id FROM roles WHERE role_key = $1", [roleKey]);
    if (role.rowCount > 0) {
      await query(
        `INSERT INTO user_roles(user_id, role_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [userId, role.rows[0].id]
      );
    }
  }

  return userId;
}

async function seedDemoUsers() {
  const demoPassword = "continuum12345";
  const users = {};

  users.admin = await upsertUser({
    username: "admin",
    displayName: "Default Admin",
    mobile: "5551110000",
    badgeCode: "BADGE-ADMIN-001",
    password: "adminpass1234",
    roles: ["facilities_admin", "staff"]
  });

  users.participant1 = await upsertUser({
    username: "participant1",
    displayName: "Avery Carter",
    mobile: "5551110001",
    badgeCode: "BADGE-PART-001",
    password: demoPassword,
    roles: ["participant"]
  });

  users.participant2 = await upsertUser({
    username: "participant2",
    displayName: "Riley Morgan",
    mobile: "5551110002",
    badgeCode: "BADGE-PART-002",
    password: demoPassword,
    roles: ["participant"]
  });

  users.staff = await upsertUser({
    username: "staff1",
    displayName: "Jordan Lee",
    mobile: "5551110003",
    badgeCode: "BADGE-STAF-001",
    password: demoPassword,
    roles: ["staff", "reviewer"]
  });

  users.security = await upsertUser({
    username: "security1",
    displayName: "Morgan Quinn",
    mobile: "5551110004",
    badgeCode: "BADGE-SECU-001",
    password: demoPassword,
    roles: ["security_officer"]
  });

  users.facilities = await upsertUser({
    username: "facilities1",
    displayName: "Taylor Brooks",
    mobile: "5551110005",
    badgeCode: "BADGE-FACL-001",
    password: demoPassword,
    roles: ["facilities_admin"]
  });

  users.moderator = await upsertUser({
    username: "moderator1",
    displayName: "Casey Rivera",
    mobile: "5551110006",
    badgeCode: "BADGE-MODR-001",
    password: demoPassword,
    roles: ["moderator"]
  });

  users.reviewer = await upsertUser({
    username: "reviewer1",
    displayName: "Jamie Ellis",
    mobile: "5551110008",
    badgeCode: "BADGE-REVR-001",
    password: demoPassword,
    roles: ["reviewer"]
  });

  users.advisor = await upsertUser({
    username: "advisor1",
    displayName: "Dr. Harper Lane",
    mobile: "5551110007",
    badgeCode: "BADGE-ADVR-001",
    password: demoPassword,
    roles: ["staff", "reviewer"]
  });

  return users;
}

async function seedReferenceData(users) {
  await query(
    `INSERT INTO sensitive_terms(term, match_mode, severity, is_active, updated_by)
     VALUES
       ('bannedword', 'contains', 'high', true, $1),
       ('hatephrase', 'contains', 'high', true, $1),
       ('pirated', 'contains', 'medium', true, $1)
     ON CONFLICT (term) DO NOTHING`,
    [users.moderator]
  );

  await query(
    `INSERT INTO dictionary_terms(term, created_by)
     VALUES ('robotics', $1), ('makerlab', $1), ('continuum', $1)
     ON CONFLICT (term) DO NOTHING`,
    [users.admin]
  );

  await query(
    `INSERT INTO synonyms(source_term, synonym_term, created_by)
     VALUES
      ('robotics', 'automation', $1),
      ('coding', 'programming', $1),
      ('classroom', 'room', $1)
     ON CONFLICT (source_term, synonym_term) DO NOTHING`,
    [users.admin]
  );
}

async function seedRoomsAndClasses(users) {
  const roomRows = [
    ["BLD-A", "F1", "A101", 40, "Projector,Whiteboard", "Wheelchair ramp nearby", ["available", "lab"]],
    ["BLD-A", "F2", "A204", 30, "Computers,Smart display", "Elevator access", ["available", "computer"]],
    ["BLD-B", "F1", "B110", 50, "Stage,Audio", "Accessible entrance", ["available", "lecture"]]
  ];

  const rooms = {};
  for (const row of roomRows) {
    const inserted = await query(
      `INSERT INTO rooms(building_code, floor_code, room_code, capacity, equipment, accessibility_notes, availability_tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (building_code, floor_code, room_code)
       DO UPDATE SET capacity = EXCLUDED.capacity,
                     equipment = EXCLUDED.equipment,
                     accessibility_notes = EXCLUDED.accessibility_notes,
                     availability_tags = EXCLUDED.availability_tags,
                     updated_at = now()
       RETURNING id`,
      row
    );
    rooms[`${row[0]}-${row[1]}-${row[2]}`] = inserted.rows[0].id;
  }

  const now = new Date();
  const openAt = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const closeAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const pastOpen = new Date("2026-03-01T09:00:00");
  const pastClose = new Date("2026-03-20T17:00:00");

  const classes = [
    {
      code: "CLS-ROBO-101",
      title: "Robotics Fundamentals",
      description: "Hands-on robotics build session",
      buildingCode: "BLD-A",
      registrationOpenAt: openAt,
      registrationCloseAt: closeAt,
      sessions: [
        {
          roomKey: "BLD-A-F1-A101",
          startsAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
          endsAt: new Date(now.getTime() + 4 * 60 * 60 * 1000),
          seatQuota: 40
        },
        {
          roomKey: "BLD-A-F2-A204",
          startsAt: new Date(now.getTime() + 5 * 60 * 60 * 1000),
          endsAt: new Date(now.getTime() + 7 * 60 * 60 * 1000),
          seatQuota: 30
        }
      ]
    },
    {
      code: "CLS-MEDIA-201",
      title: "Community Media Production",
      description: "Audio and video production workshop",
      buildingCode: "BLD-B",
      registrationOpenAt: pastOpen,
      registrationCloseAt: pastClose,
      sessions: [
        {
          roomKey: "BLD-B-F1-B110",
          startsAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          endsAt: new Date(now.getTime() + 27 * 60 * 60 * 1000),
          seatQuota: 40
        }
      ]
    }
  ];

  const seededSessions = [];

  for (const item of classes) {
    const classRes = await query(
      `INSERT INTO classes(code, title, description, building_code, registration_open_at, registration_close_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (code)
       DO UPDATE SET title = EXCLUDED.title,
                     description = EXCLUDED.description,
                     building_code = EXCLUDED.building_code,
                     registration_open_at = EXCLUDED.registration_open_at,
                     registration_close_at = EXCLUDED.registration_close_at,
                     updated_at = now()
       RETURNING id`,
      [item.code, item.title, item.description, item.buildingCode, item.registrationOpenAt, item.registrationCloseAt]
    );

    const classId = classRes.rows[0].id;
    for (const session of item.sessions) {
      const sessionRes = await query(
        `INSERT INTO sessions(class_id, room_id, starts_at, ends_at, seat_quota)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [classId, rooms[session.roomKey], session.startsAt, session.endsAt, session.seatQuota]
      );

      if (sessionRes.rowCount > 0) {
        seededSessions.push({ id: sessionRes.rows[0].id, classCode: item.code });
      } else {
        const lookup = await query(
          `SELECT id
           FROM sessions
           WHERE class_id = $1 AND starts_at = $2 AND ends_at = $3
           LIMIT 1`,
          [classId, session.startsAt, session.endsAt]
        );
        if (lookup.rowCount > 0) {
          seededSessions.push({ id: lookup.rows[0].id, classCode: item.code });
        }
      }
    }
  }

  return seededSessions;
}

async function seedDemoFlow(users, sessions) {
  const roboSession = sessions.find((s) => s.classCode === "CLS-ROBO-101");
  if (!roboSession) {
    return;
  }

  await withTx(async (client) => {
    const regOne = await client.query(
      `INSERT INTO registrations(user_id, session_id, status)
       VALUES ($1, $2, 'confirmed')
       ON CONFLICT (user_id, session_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()
       RETURNING id`,
      [users.participant1, roboSession.id]
    );

    const regTwo = await client.query(
      `INSERT INTO registrations(user_id, session_id, status)
       VALUES ($1, $2, 'pending_advisor')
       ON CONFLICT (user_id, session_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()
       RETURNING id`,
      [users.participant2, roboSession.id]
    );

    await client.query(
      `INSERT INTO advisor_bind_requests(registration_id, advisor_id, requester_id, status)
       VALUES ($1, $2, $3, 'pending')
       ON CONFLICT DO NOTHING`,
      [regTwo.rows[0].id, users.advisor, users.participant2]
    );

    const existingPostOne = await client.query(
      `SELECT id
       FROM posts
       WHERE author_id = $1 AND body = 'Looking for teammates for Robotics Fundamentals.'
       LIMIT 1`,
      [users.participant1]
    );
    const postOne = existingPostOne.rowCount
      ? existingPostOne
      : await client.query(
          `INSERT INTO posts(author_id, body, status)
           VALUES ($1, 'Looking for teammates for Robotics Fundamentals.', 'visible')
           RETURNING id`,
          [users.participant1]
        );

    await client.query(
      `INSERT INTO comments(post_id, author_id, body, status)
       VALUES ($1, $2, 'I can join and help with coding tasks.', 'visible')
       ON CONFLICT DO NOTHING`,
      [postOne.rows[0].id, users.participant2]
    );

    await client.query(
      `INSERT INTO likes(post_id, user_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [postOne.rows[0].id, users.staff]
    );

    await client.query(
      `INSERT INTO favorites(post_id, user_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [postOne.rows[0].id, users.participant2]
    );

    const existingNoisyPost = await client.query(
      `SELECT id
       FROM posts
       WHERE author_id = $1 AND body = 'This post should go to moderation queue.'
       LIMIT 1`,
      [users.staff]
    );
    const noisyPost = existingNoisyPost.rowCount
      ? existingNoisyPost
      : await client.query(
          `INSERT INTO posts(author_id, body, status)
           VALUES ($1, 'This post should go to moderation queue.', 'visible')
           RETURNING id`,
          [users.staff]
        );

    await client.query(
      `INSERT INTO reports(target_type, target_id, reporter_id, reason)
       VALUES
         ('post', $1, $2, 'Spam'),
         ('post', $1, $3, 'Off-topic'),
         ('post', $1, $4, 'Abusive')
       ON CONFLICT DO NOTHING`,
      [noisyPost.rows[0].id, users.participant1, users.participant2, users.admin]
    );

    await client.query(
      `INSERT INTO moderation_cases(target_type, target_id, status)
       VALUES ('post', $1, 'queued')
       ON CONFLICT (target_type, target_id) DO NOTHING`,
      [noisyPost.rows[0].id]
    );
  });
}

export async function seedBaseData() {
  for (const key of roleKeys) {
    await query(
      `INSERT INTO roles(role_key, role_name)
       VALUES ($1, $2)
       ON CONFLICT (role_key) DO NOTHING`,
      [key, key.replaceAll("_", " ")]
    );
  }

  await query(
    `INSERT INTO rate_limit_policy(action_key, limit_count, window_seconds)
     VALUES
       ('comment_create', 6, 60),
       ('like_create', 30, 60)
     ON CONFLICT (action_key) DO UPDATE
     SET limit_count = EXCLUDED.limit_count,
         window_seconds = EXCLUDED.window_seconds,
         updated_at = now()`
  );

  if (!config.enableDemoSeed) {
    console.log("Demo seed disabled by configuration; only base roles/policies were ensured");
    return;
  }

  const users = await seedDemoUsers();
  await seedReferenceData(users);
  const sessions = await seedRoomsAndClasses(users);
  await seedDemoFlow(users, sessions);

  const usernames = Object.values(users).length;
  console.log(`Seeded ${usernames} demo users and baseline sample data for local development. Credentials are documented in SMOKE_VERIFICATION.md and are never emitted to server logs.`);
}
