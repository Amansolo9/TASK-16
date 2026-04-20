import { expect, test } from "@playwright/test";

function createApiRouter(handler) {
  return async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = request.method();
    let body = null;

    const raw = request.postData();
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }

    const res = await handler({ method, path, query: url.searchParams, body });
    if (!res) {
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "NOT_MOCKED" }) });
      return;
    }

    await route.fulfill({
      status: res.status || 200,
      contentType: "application/json",
      body: JSON.stringify(res.body || {})
    });
  };
}

test("registration eligibility shows critical warning feedback", async ({ page }) => {
  await page.route(
    "**/api/**",
    createApiRouter(async ({ method, path }) => {
      if (method === "GET" && path === "/auth/me") {
        return { body: { id: "u-participant", username: "participant1", displayName: "Participant One", roles: ["participant"] } };
      }
      if (method === "GET" && path === "/registration/catalog") {
        return {
          body: {
            items: [
              {
                id: "session-1",
                class_code: "CLS-REG",
                class_title: "Registration Session",
                starts_at: new Date().toISOString(),
                ends_at: new Date(Date.now() + 3600_000).toISOString(),
                seat_quota: 10,
                confirmed_count: 10,
                room_code: "A101"
              }
            ]
          }
        };
      }
      if (method === "GET" && path === "/registration/my") return { body: { items: [] } };
      if (method === "GET" && path === "/registration/teams/my") return { body: { items: [] } };
      if (method === "GET" && path === "/registration/team-invites/my") return { body: { items: [] } };
      if (method === "POST" && path === "/registration/eligibility-check") {
        return {
          body: {
            eligible: false,
            reasonCodes: ["WINDOW_CLOSED", "SEAT_QUOTA_REACHED", "DUPLICATE_REGISTRATION", "OVERLAPPING_SESSION"]
          }
        };
      }
      return null;
    })
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Registration" }).click();
  await page.getByRole("button", { name: /CLS-REG/ }).click();

  await expect(page.getByText("Registration is closed for this session.")).toBeVisible();
  await expect(page.getByText("Session quota is full.")).toBeVisible();
  await expect(page.getByText("You are already registered for this session.")).toBeVisible();
  await expect(page.getByText("You already have a conflicting session.")).toBeVisible();
});

test("security check-in smoke flow supports lookup and anti-passback rejection", async ({ page }) => {
  let checkinCalls = 0;

  await page.route(
    "**/api/**",
    createApiRouter(async ({ method, path, body }) => {
      if (method === "GET" && path === "/auth/me") {
        return { body: { id: "u-security", username: "security1", displayName: "Security One", roles: ["security_officer"] } };
      }
      if (method === "GET" && path === "/security/active-ledger") return { body: { items: [] } };
      if (method === "GET" && path === "/security/exceptions") return { body: { items: [] } };
      if (method === "POST" && path === "/security/lookup-identifier") {
        if (body?.badgeCode === "BADGE-123") {
          return { body: { user: { id: "u-target", username: "target", display_name: "Target User", mobile_masked: "555****000" } } };
        }
        return { status: 404, body: { error: "IDENTIFIER_NOT_FOUND" } };
      }
      if (method === "GET" && path === "/security/eligible-sessions/u-target") {
        return { body: { items: [{ session_id: "session-1", code: "CLS-SEC", title: "Security Session" }] } };
      }
      if (method === "POST" && path === "/security/check-in") {
        checkinCalls += 1;
        if (checkinCalls === 1) return { body: { ledger: { id: "l-1" }, crossLocation: false } };
        return { status: 409, body: { error: "ANTI_PASSBACK_BLOCKED", reasonCode: "CHECKIN_WITHIN_10_MINUTES" } };
      }
      return null;
    })
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Security" }).click();

  await page.locator("#sec-badge").fill("BADGE-123");
  await page.getByRole("button", { name: "Lookup" }).click();

  await expect(page.getByText("Target User")).toBeVisible();
  await expect(page.getByText("555****000")).toBeVisible();

  await page.locator("#sec-session").selectOption("session-1");
  await page.locator("#sec-building").fill("BLD-A");
  await page.getByRole("button", { name: "Check In" }).click();
  await expect(page.locator("footer.status")).toContainText("Check-in recorded.");

  await page.getByRole("button", { name: "Check In" }).click();
  await expect(page.locator("footer.status")).toContainText("ANTI_PASSBACK_BLOCKED");
});

test("facilities CSV import interaction shows errors and successful follow-up", async ({ page }) => {
  const errorsByJob = {
    "job-error": [
      {
        row_number: 2,
        field_name: "capacity",
        error_type: "invalid",
        message: "capacity must be a positive number"
      }
    ],
    "job-ok": []
  };

  await page.route(
    "**/api/**",
    createApiRouter(async ({ method, path, body }) => {
      if (method === "GET" && path === "/auth/me") {
        return { body: { id: "u-fac", username: "facilities1", displayName: "Facilities One", roles: ["facilities_admin"] } };
      }
      if (method === "GET" && path === "/facilities/rooms") return { body: { items: [] } };
      if (method === "POST" && path === "/facilities/rooms/import") {
        const hasInvalidToken = String(body?.csvText || "").includes("invalid");
        return { body: { jobId: hasInvalidToken ? "job-error" : "job-ok", successCount: hasInvalidToken ? 1 : 2, errorsCount: hasInvalidToken ? 1 : 0 } };
      }
      if (method === "GET" && path.startsWith("/facilities/rooms/import/") && path.endsWith("/errors")) {
        const parts = path.split("/");
        const jobId = parts[4];
        return { body: { items: errorsByJob[jobId] || [] } };
      }
      return null;
    })
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Facilities" }).click();

  await page.locator("#fac-csv").fill([
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-A,F1,A101,invalid,Projector,Wheelchair,available"
  ].join("\n"));
  await page.getByRole("button", { name: "Run Import" }).click();

  await expect(page.getByText("Job ID: job-error")).toBeVisible();
  await expect(page.getByText("Row 2 · capacity")).toBeVisible();

  await page.locator("#fac-csv").fill([
    "building_code,floor_code,room_code,capacity,equipment,accessibility_notes,availability_tags",
    "BLD-A,F1,A101,20,Projector,Wheelchair,available",
    "BLD-A,F1,A102,25,Whiteboard,Near elevator,available"
  ].join("\n"));
  await page.getByRole("button", { name: "Run Import" }).click();

  await expect(page.getByText("Job ID: job-ok")).toBeVisible();
  await expect(page.getByText("Row 2 · capacity")).toHaveCount(0);
});

test("facilities class and session mutation controls call expected endpoints", async ({ page }) => {
  const calls = [];

  await page.route(
    "**/api/**",
    createApiRouter(async ({ method, path, body }) => {
      if (method === "GET" && path === "/auth/me") {
        return { body: { id: "u-fac-ops", username: "facilities1", displayName: "Facilities Ops", roles: ["facilities_admin"] } };
      }
      if (method === "GET" && path === "/facilities/rooms") {
        return { body: { items: [{ id: "room-1", building_code: "BLD-A", floor_code: "F1", room_code: "A101", capacity: 20 }] } };
      }
      if (method === "GET" && path === "/registration/catalog") {
        return {
          body: {
            items: [
              {
                id: "session-ops-1",
                class_id: "class-ops-1",
                class_code: "CLS-OPS",
                class_title: "Operations Class",
                description: "Original description",
                building_code: "BLD-A",
                registration_open_at: "2026-04-01T09:00:00.000Z",
                registration_close_at: "2026-04-05T17:00:00.000Z",
                room_id: "room-1",
                starts_at: "2026-04-07T13:00:00.000Z",
                ends_at: "2026-04-07T15:00:00.000Z",
                seat_quota: 22,
                confirmed_count: 5,
                room_code: "A101"
              }
            ]
          }
        };
      }
      if (method === "PUT" && path === "/facilities/classes/class-ops-1") {
        calls.push({ method, path, body });
        return {
          body: {
            classItem: {
              id: "class-ops-1",
              code: body?.code || "CLS-OPS",
              title: body?.title || "Operations Class"
            }
          }
        };
      }
      if (method === "PUT" && path === "/facilities/sessions/session-ops-1") {
        calls.push({ method, path, body });
        return {
          body: {
            session: {
              id: "session-ops-1",
              room_id: body?.roomId || "room-1",
              seat_quota: body?.seatQuota || 22
            }
          }
        };
      }
      if (method === "DELETE" && path === "/facilities/sessions/session-ops-1") {
        calls.push({ method, path });
        return { body: { ok: true } };
      }
      if (method === "DELETE" && path === "/facilities/classes/class-ops-1") {
        calls.push({ method, path });
        return { body: { ok: true } };
      }
      return null;
    })
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Facilities" }).click();

  await page.getByRole("button", { name: /CLS-OPS/ }).click();

  await page.locator("#fac-class-title").fill("Operations Class Updated");
  await page.getByRole("button", { name: "Save Class" }).click();

  await page.locator("#fac-session-quota").fill("30");
  await page.getByRole("button", { name: "Save Session" }).click();

  await page.getByRole("button", { name: "Delete Session" }).click();
  await page.getByRole("button", { name: "Delete Class" }).click();

  expect(calls.map((entry) => `${entry.method} ${entry.path}`)).toEqual([
    "PUT /facilities/classes/class-ops-1",
    "PUT /facilities/sessions/session-ops-1",
    "DELETE /facilities/sessions/session-ops-1",
    "DELETE /facilities/classes/class-ops-1"
  ]);
  expect(calls[0].body.title).toBe("Operations Class Updated");
  expect(calls[1].body.seatQuota).toBe(30);
});

test("moderation queue smoke flow supports hide, restore, and escalation actions", async ({ page }) => {
  const moderationCalls = [];

  await page.route(
    "**/api/**",
    createApiRouter(async ({ method, path, body }) => {
      if (method === "GET" && path === "/auth/me") {
        return { body: { id: "u-mod", username: "moderator1", displayName: "Moderator One", roles: ["moderator"] } };
      }
      if (method === "GET" && path === "/community/moderation/queue") {
        return {
          body: {
            items: [
              {
                id: "case-1",
                target_type: "post",
                target_id: "post-1",
                status: "queued",
                report_count: 3,
                content_author: "Reporter",
                content_preview: "Flagged content"
              }
            ]
          }
        };
      }
      if (method === "POST" && path.startsWith("/community/moderation/") && path.endsWith("/action")) {
        moderationCalls.push({ path, action: body?.action });
        return { body: { ok: true } };
      }
      return null;
    })
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Moderation" }).click();

  await expect(page.getByRole("heading", { name: "Moderation Queue" })).toBeVisible();
  await page.locator("#mod-case-id").fill("case-1");

  await page.locator("#mod-action").selectOption("hidden");
  await page.locator("#mod-note").fill("Hide for policy breach");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect.poll(() => moderationCalls.length).toBe(1);
  await expect(page.locator("#mod-case-id")).toHaveValue("");

  await page.locator("#mod-case-id").fill("case-1");
  await expect(page.locator("#mod-case-id")).toHaveValue("case-1");
  await page.locator("#mod-action").selectOption("restored");
  await page.locator("#mod-note").fill("Restore after review");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect.poll(() => moderationCalls.length).toBe(2);
  await expect(page.locator("#mod-case-id")).toHaveValue("");

  await page.locator("#mod-case-id").fill("case-1");
  await expect(page.locator("#mod-case-id")).toHaveValue("case-1");
  await page.locator("#mod-action").selectOption("escalated");
  await page.locator("#mod-note").fill("Escalate to senior moderator");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect.poll(() => moderationCalls.length).toBe(3);

  expect(moderationCalls).toEqual([
    { path: "/community/moderation/case-1/action", action: "hidden" },
    { path: "/community/moderation/case-1/action", action: "restored" },
    { path: "/community/moderation/case-1/action", action: "escalated" }
  ]);
});
