export const uuidStringSchema = { type: "string", format: "uuid" };

export const uuidOrNullSchema = { type: ["string", "null"], format: "uuid" };

export const uuidIdParamSchema = {
  type: "object",
  required: ["id"],
  properties: {
    id: uuidStringSchema
  }
};

export const authSignupBodySchema = {
  type: "object",
  required: ["username", "displayName", "mobile", "password", "confirmPassword"],
  properties: {
    username: { type: "string", minLength: 1 },
    displayName: { type: "string", minLength: 1 },
    mobile: { type: "string", minLength: 1 },
    password: { type: "string", minLength: 12 },
    confirmPassword: { type: "string", minLength: 12 }
  }
};

export const authLoginBodySchema = {
  type: "object",
  required: ["username", "password"],
  properties: {
    username: { type: "string", minLength: 1 },
    password: { type: "string", minLength: 12 }
  }
};

export const communityLikeBodySchema = {
  type: "object",
  required: ["postId"],
  properties: {
    postId: uuidStringSchema
  }
};

export const communityBlockBodySchema = {
  type: "object",
  required: ["blockedUserId"],
  properties: {
    blockedUserId: uuidStringSchema
  }
};

export const communityReportBodySchema = {
  type: "object",
  required: ["targetType", "targetId", "reason"],
  properties: {
    targetType: { type: "string", enum: ["post", "comment"] },
    targetId: uuidStringSchema,
    reason: { type: "string", minLength: 1, pattern: "\\S" }
  }
};

export const facilitiesRoomCreateBodySchema = {
  type: "object",
  required: ["buildingCode", "floorCode", "roomCode", "capacity"],
  properties: {
    buildingCode: { type: "string", minLength: 1 },
    floorCode: { type: "string", minLength: 1 },
    roomCode: { type: "string", minLength: 1 },
    capacity: { type: "integer" },
    equipment: { type: "string" },
    accessibilityNotes: { type: "string" },
    availabilityTags: { type: "array", items: { type: "string" } }
  }
};

export const facilitiesRoomUpdateBodySchema = {
  type: "object",
  properties: {
    capacity: { type: "integer" },
    equipment: { type: "string" },
    accessibilityNotes: { type: "string" },
    availabilityTags: { type: "array", items: { type: "string" } }
  }
};

export const facilitiesClassUpdateBodySchema = {
  type: "object",
  properties: {
    code: { type: "string" },
    title: { type: "string" },
    description: { type: "string" },
    buildingCode: { type: "string" },
    registrationOpenAt: { type: ["string", "null"], format: "date-time" },
    registrationCloseAt: { type: ["string", "null"], format: "date-time" }
  }
};

export const facilitiesClassCreateBodySchema = {
  type: "object",
  required: ["code", "title", "buildingCode", "registrationOpenAt", "registrationCloseAt"],
  properties: {
    code: { type: "string", minLength: 1, pattern: "\\S" },
    title: { type: "string", minLength: 1, pattern: "\\S" },
    description: { type: "string" },
    buildingCode: { type: "string", minLength: 1, pattern: "\\S" },
    registrationOpenAt: { type: "string", format: "date-time" },
    registrationCloseAt: { type: "string", format: "date-time" }
  }
};

export const facilitiesSessionUpdateBodySchema = {
  type: "object",
  properties: {
    roomId: uuidOrNullSchema,
    startsAt: { type: ["string", "null"], format: "date-time" },
    endsAt: { type: ["string", "null"], format: "date-time" },
    seatQuota: { type: ["integer", "null"], minimum: 1 }
  }
};

export const facilitiesSessionCreateBodySchema = {
  type: "object",
  required: ["classId", "startsAt", "endsAt", "seatQuota"],
  properties: {
    classId: uuidStringSchema,
    roomId: uuidOrNullSchema,
    startsAt: { type: "string", format: "date-time" },
    endsAt: { type: "string", format: "date-time" },
    seatQuota: { type: "integer", minimum: 1 }
  }
};
