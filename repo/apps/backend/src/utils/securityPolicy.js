export function evaluateSessionTimeValidity({ now, startsAt, endsAt, earlyCheckinMinutes = 0 }) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      valid: false,
      code: "INVALID_SESSION_TIME",
      message: "Session schedule is invalid"
    };
  }

  if (now > end) {
    return {
      valid: false,
      code: "SESSION_TIME_EXPIRED",
      message: "Session has already ended"
    };
  }

  if (earlyCheckinMinutes > 0) {
    const earliest = new Date(start.getTime() - earlyCheckinMinutes * 60_000);
    if (now < earliest) {
      return {
        valid: false,
        code: "EARLY_CHECKIN_NOT_ALLOWED",
        message: `Check-in opens ${earlyCheckinMinutes} minutes before session start`
      };
    }
  }

  return { valid: true };
}
