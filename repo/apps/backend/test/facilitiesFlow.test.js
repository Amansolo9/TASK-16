import test from "node:test";
import assert from "node:assert/strict";
import {
  authHeaders,
  buildTestApp,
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

test("room creation/update validates inputs and enforces RBAC", async () => {
  await createUser({ username: "fac-admin", displayName: "Facilities Admin", roles: ["facilities_admin"] });
  await createUser({ username: "fac-participant", displayName: "Participant", roles: ["participant"] });

  const admin = await login(app, { username: "fac-admin", password: "password123456" });
  const participant = await login(app, { username: "fac-participant", password: "password123456" });

  const create = await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-A",
      floorCode: "F1",
      roomCode: "A101",
      capacity: 40,
      equipment: "projector"
    }
  });
  assert.equal(create.statusCode, 200);
  assert.equal(create.json().room.capacity, 40);

  const forbiddenCreate = await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(participant.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-A",
      floorCode: "F1",
      roomCode: "A102",
      capacity: 20
    }
  });
  assert.equal(forbiddenCreate.statusCode, 403);

  const invalid = await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-A",
      floorCode: "F1",
      roomCode: "A103",
      capacity: 0
    }
  });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.json().error, "VALIDATION_FAILED");

  const roomId = create.json().room.id;
  const update = await app.inject({
    method: "PUT",
    url: `/facilities/rooms/${roomId}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      capacity: 55,
      equipment: "projector, whiteboard"
    }
  });
  assert.equal(update.statusCode, 200);
  assert.equal(update.json().room.capacity, 55);

  const forbiddenUpdate = await app.inject({
    method: "PUT",
    url: `/facilities/rooms/${roomId}`,
    headers: { ...authHeaders(participant.cookie), "content-type": "application/json" },
    payload: { capacity: 60 }
  });
  assert.equal(forbiddenUpdate.statusCode, 403);
});

test("room history returns ordered changes with change metadata", async () => {
  await createUser({ username: "fac-admin-h", displayName: "Facilities Admin H", roles: ["facilities_admin"] });
  await createUser({ username: "fac-participant-h", displayName: "Participant H", roles: ["participant"] });

  const admin = await login(app, { username: "fac-admin-h", password: "password123456" });
  const participant = await login(app, { username: "fac-participant-h", password: "password123456" });

  const create = await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-B",
      floorCode: "F2",
      roomCode: "B201",
      capacity: 30,
      equipment: "screen"
    }
  });
  const roomId = create.json().room.id;

  await app.inject({
    method: "PUT",
    url: `/facilities/rooms/${roomId}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { capacity: 45 }
  });

  const history = await app.inject({
    method: "GET",
    url: `/facilities/rooms/${roomId}/history`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(history.statusCode, 200);
  assert.equal(history.json().items.length >= 2, true);
  assert.equal(history.json().items[0].change_payload.action, "update");
  assert.equal(history.json().items[1].change_payload.action, "create");
  assert.equal(history.json().items[0].changed_by_name, "Facilities Admin H");

  const forbidden = await app.inject({
    method: "GET",
    url: `/facilities/rooms/${roomId}/history`,
    headers: authHeaders(participant.cookie)
  });
  assert.equal(forbidden.statusCode, 403);
});

test("CSV import supports all_or_nothing and partial_accept modes with persisted errors", async () => {
  await createUser({ username: "fac-admin-i", displayName: "Facilities Admin I", roles: ["facilities_admin"] });
  const admin = await login(app, { username: "fac-admin-i", password: "password123456" });

  const allValidCsv = [
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-C,F1,C101,20,Projector,Wheelchair,available|projector",
    "BLD-C,F1,C102,25,Whiteboard,Near elevator,available"
  ].join("\n");

  const allValid = await app.inject({
    method: "POST",
    url: "/facilities/rooms/import",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { csvText: allValidCsv, mode: "all_or_nothing" }
  });
  assert.equal(allValid.statusCode, 200);
  assert.equal(allValid.json().successCount, 2);
  assert.equal(allValid.json().errorsCount, 0);

  const validJob = await app.inject({
    method: "GET",
    url: `/facilities/rooms/import/${allValid.json().jobId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(validJob.json().job.status, "completed");

  await resetDatabase();
  await ensureBaseRoles();
  await createUser({ username: "fac-admin-i2", displayName: "Facilities Admin I2", roles: ["facilities_admin"] });
  const admin2 = await login(app, { username: "fac-admin-i2", password: "password123456" });

  const allOrNothingInvalidCsv = [
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-D,F1,D101,,Projector,Wheelchair,available",
    "BLD-D,F1,D102,30,Whiteboard,Near stairs,available"
  ].join("\n");

  const allOrNothingInvalid = await app.inject({
    method: "POST",
    url: "/facilities/rooms/import",
    headers: { ...authHeaders(admin2.cookie), "content-type": "application/json" },
    payload: { csvText: allOrNothingInvalidCsv, mode: "all_or_nothing" }
  });
  assert.equal(allOrNothingInvalid.statusCode, 200);
  assert.equal(allOrNothingInvalid.json().successCount, 0);
  assert.equal(allOrNothingInvalid.json().errorsCount > 0, true);

  const failedJob = await app.inject({
    method: "GET",
    url: `/facilities/rooms/import/${allOrNothingInvalid.json().jobId}`,
    headers: authHeaders(admin2.cookie)
  });
  assert.equal(failedJob.json().job.status, "failed");

  const failedErrors = await app.inject({
    method: "GET",
    url: `/facilities/rooms/import/${allOrNothingInvalid.json().jobId}/errors`,
    headers: authHeaders(admin2.cookie)
  });
  assert.equal(failedErrors.json().items.length > 0, true);

  const noRooms = await dbQuery("SELECT count(*)::int AS n FROM rooms");
  assert.equal(noRooms.rows[0].n, 0);

  const mixedOrderAllOrNothingCsv = [
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-D,F1,D201,20,Projector,Wheelchair,available",
    "BLD-D,F1,D202,,Whiteboard,Near stairs,available"
  ].join("\n");

  const mixedOrderImport = await app.inject({
    method: "POST",
    url: "/facilities/rooms/import",
    headers: { ...authHeaders(admin2.cookie), "content-type": "application/json" },
    payload: { csvText: mixedOrderAllOrNothingCsv, mode: "all_or_nothing" }
  });
  assert.equal(mixedOrderImport.statusCode, 200);
  assert.equal(mixedOrderImport.json().successCount, 0);
  assert.equal(mixedOrderImport.json().errorsCount > 0, true);

  const stillNoRooms = await dbQuery("SELECT count(*)::int AS n FROM rooms");
  assert.equal(stillNoRooms.rows[0].n, 0);

  const partialCsv = [
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-E,F1,E101,35,Projector,Wheelchair,available|projector",
    "BLD-E,F1,E102,invalid,Whiteboard,Near elevator,available",
    "BLD-E,F1,E103,28,Speaker,Near stairs,available"
  ].join("\n");

  const partial = await app.inject({
    method: "POST",
    url: "/facilities/rooms/import",
    headers: { ...authHeaders(admin2.cookie), "content-type": "application/json" },
    payload: { csvText: partialCsv, mode: "partial_accept" }
  });
  assert.equal(partial.statusCode, 200);
  assert.equal(partial.json().successCount, 2);
  assert.equal(partial.json().errorsCount, 1);

  const partialJob = await app.inject({
    method: "GET",
    url: `/facilities/rooms/import/${partial.json().jobId}`,
    headers: authHeaders(admin2.cookie)
  });
  assert.equal(partialJob.json().job.status, "completed_with_errors");

  const partialErrors = await app.inject({
    method: "GET",
    url: `/facilities/rooms/import/${partial.json().jobId}/errors`,
    headers: authHeaders(admin2.cookie)
  });
  assert.equal(partialErrors.statusCode, 200);
  assert.equal(partialErrors.json().items.length, 1);
  assert.equal(partialErrors.json().items[0].field_name, "capacity");
});

test("CSV export preserves header ordering and room row content", async () => {
  await createUser({ username: "fac-admin-e", displayName: "Facilities Admin E", roles: ["facilities_admin"] });
  const admin = await login(app, { username: "fac-admin-e", password: "password123456" });

  await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-X",
      floorCode: "F1",
      roomCode: "X101",
      capacity: 22,
      equipment: "Projector",
      accessibilityNotes: "Near elevator",
      availabilityTags: ["available", "projector"]
    }
  });

  await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-X",
      floorCode: "F2",
      roomCode: "X201",
      capacity: 18,
      equipment: "Whiteboard",
      accessibilityNotes: "Near stairs",
      availabilityTags: ["available"]
    }
  });

  const exported = await app.inject({
    method: "GET",
    url: "/facilities/rooms/export",
    headers: authHeaders(admin.cookie)
  });

  assert.equal(exported.statusCode, 200);
  assert.equal(exported.headers["content-type"].includes("text/csv"), true);

  const lines = exported.body.trim().split("\n");
  assert.equal(lines[0], "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags");
  assert.equal(lines[1], '"BLD-X","F1","X101","22","Projector","Near elevator","available|projector"');
  assert.equal(lines[2], '"BLD-X","F2","X201","18","Whiteboard","Near stairs","available"');
});
