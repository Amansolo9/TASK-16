export function getBody(request) {
  if (request?.body && typeof request.body === "object") {
    return request.body;
  }
  return {};
}

export function missingRequiredFields(payload, fields) {
  return fields.filter((field) => {
    const value = payload?.[field];
    if (value === null || value === undefined) {
      return true;
    }
    if (typeof value === "string" && value.trim() === "") {
      return true;
    }
    return false;
  });
}

export function nonEmptyString(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
}

export function hasMinLength(value, minLen) {
  return nonEmptyString(value).length >= minLen;
}

export function toOptionalIso(value) {
  if (value === undefined) {
    return undefined;
  }
  const normalized = nonEmptyString(value);
  return normalized || null;
}

export function isValidIso(value) {
  if (!value) {
    return false;
  }
  return !Number.isNaN(new Date(value).getTime());
}

export function toPositiveInteger(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

export function fieldsMatch(left, right) {
  return String(left) === String(right);
}

export function normalizeSignupPayload(payload = {}) {
  return {
    username: nonEmptyString(payload.username),
    displayName: nonEmptyString(payload.displayName),
    mobile: nonEmptyString(String(payload.mobile || "")),
    password: String(payload.password || ""),
    confirmPassword: String(payload.confirmPassword || "")
  };
}

export function isChronological(start, end) {
  return new Date(start).getTime() < new Date(end).getTime();
}

export function createBodyFieldTrimmer(fields = []) {
  return async function bodyFieldTrimmer(request) {
    if (!request.body || typeof request.body !== "object") {
      return;
    }
    for (const field of fields) {
      if (typeof request.body[field] === "string") {
        request.body[field] = request.body[field].trim();
      }
    }
  };
}

export function createBodyLowercaseNormalizer(fields = []) {
  return async function bodyLowercaseNormalizer(request) {
    if (!request.body || typeof request.body !== "object") {
      return;
    }
    for (const field of fields) {
      if (typeof request.body[field] === "string") {
        request.body[field] = request.body[field].trim().toLowerCase();
      }
    }
  };
}

export async function ensureMatchingPasswords(request, reply) {
  const password = request.body?.password;
  const confirmPassword = request.body?.confirmPassword;
  if (!fieldsMatch(password, confirmPassword)) {
    return reply.code(400).send({ error: "PASSWORD_CONFIRM_MISMATCH" });
  }
}

export function createDistinctBodyFieldsGuard(leftField, rightField, errorCode = "FIELDS_MUST_DIFFER") {
  return async function distinctBodyFieldsGuard(request, reply) {
    if (fieldsMatch(request.body?.[leftField], request.body?.[rightField])) {
      return reply.code(400).send({ error: errorCode });
    }
  };
}

export function createChronologicalFieldsGuard(startField, endField, errorCode) {
  return async function chronologicalFieldsGuard(request, reply) {
    const start = request.body?.[startField];
    const end = request.body?.[endField];
    if (start && end && !isChronological(start, end)) {
      return reply.code(400).send({ error: errorCode });
    }
  };
}

export function createNotCurrentUserGuard(fieldName, errorCode) {
  return async function notCurrentUserGuard(request, reply) {
    if (request.body?.[fieldName] === request.currentUser?.id) {
      return reply.code(400).send({ error: errorCode });
    }
  };
}

export function validateRoomCsvRow(row) {
  const errors = [];
  if (!nonEmptyString(row.building_code)) {
    errors.push({ field: "building_code", type: "required", message: "building_code is required" });
  }
  if (!nonEmptyString(row.floor_code)) {
    errors.push({ field: "floor_code", type: "required", message: "floor_code is required" });
  }
  if (!nonEmptyString(row.room_code)) {
    errors.push({ field: "room_code", type: "required", message: "room_code is required" });
  }
  if (!row.capacity || Number.isNaN(Number(row.capacity)) || Number(row.capacity) <= 0) {
    errors.push({ field: "capacity", type: "invalid", message: "capacity must be a positive number" });
  }
  return errors;
}
