import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

let backendPort;
let webPort;
let backendUrl;
let webUrl;

test.describe.configure({ timeout: 240_000 });

let backendProc;
let webProc;

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((closeErr) => {
        if (closeErr) {
          reject(closeErr);
          return;
        }
        if (!address || typeof address === "string") {
          reject(new Error("Failed to allocate a free TCP port"));
          return;
        }
        resolve(address.port);
      });
    });
  });
}

function spawnProcess(command, cwd, env = {}) {
  const output = [];
  const child = spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    shell: true,
    windowsHide: true
  });
  child._recentOutput = output;
  const onData = (chunk) => {
    const text = String(chunk || "").trim();
    if (!text) return;
    output.push(...text.split(/\r?\n/));
    if (output.length > 100) {
      output.splice(0, output.length - 100);
    }
  };
  child.stdout?.on("data", onData);
  child.stderr?.on("data", onData);
  return child;
}

function processOutput(child) {
  if (!child?._recentOutput?.length) {
    return "<no process output captured>";
  }
  return child._recentOutput.join("\n");
}

async function waitForHttp(url, timeoutMs = 120_000, child, name = "process") {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error(
        `${name} exited with code ${child.exitCode} before ${url} became ready\n${processOutput(child)}`
      );
    }
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) {
        return;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for ${url}\n${name} output:\n${processOutput(child)}`);
}

async function stopProcess(child) {
  if (!child || child.killed) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (!child.killed) child.kill("SIGKILL");
      resolve();
    }, 8_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const testsDir = path.dirname(fileURLToPath(import.meta.url));
  const webCwd = path.resolve(testsDir, "..");
  const backendCwd = path.resolve(testsDir, "..", "..", "backend");

  backendPort = await getFreePort();
  do {
    webPort = await getFreePort();
  } while (webPort === backendPort);
  backendUrl = `http://127.0.0.1:${backendPort}`;
  webUrl = `http://127.0.0.1:${webPort}`;

  backendProc = spawnProcess(
    `"${process.execPath}" src/start.js`,
    backendCwd,
    {
      PORT: String(backendPort),
      APP_DB_ENCRYPTION_KEY: "continuum-e2e-integration-key",
      CORS_ALLOWED_ORIGINS: webUrl,
      CHECKIN_EARLY_WINDOW_MINUTES: "240",
      ENABLE_DEMO_SEED: "true",
      NODE_ENV: "development"
    }
  );

  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  webProc = spawnProcess(
    `${npmCmd} run dev -- --host 127.0.0.1 --port ${webPort}`,
    webCwd,
    {
      VITE_API_BASE_URL: backendUrl,
      VITE_API_TIMEOUT_MS: "20000"
    }
  );

  await waitForHttp(`${backendUrl}/health`, 180_000, backendProc, "backend");
  await waitForHttp(webUrl, 120_000, webProc, "web");
});

test.afterAll(async () => {
  await stopProcess(webProc);
  await stopProcess(backendProc);
});

test("live login, registration eligibility, and security check-in happy path", async ({ page }) => {
  test.setTimeout(180_000);

  await page.goto(webUrl);

  await page.locator("#username").fill("participant1");
  await page.locator("#password").fill("continuum12345");
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.getByRole("button", { name: "Registration" }).click();
  await page.locator(".session-list .item.selectable").first().click();

  await expect(page.locator(".panel")).toContainText(/Eligible to submit|Registration is|Session quota is|You are already registered|conflicting session/);

  await page.getByRole("button", { name: "Log out" }).click();

  await page.locator("#username").fill("security1");
  await page.locator("#password").fill("continuum12345");
  await page.getByRole("button", { name: "Sign In" }).click();

  await page.getByRole("button", { name: "Security" }).click();
  await page.locator("#sec-badge").fill("BADGE-PART-001");
  const lookupRequestPromise = page.waitForRequest((req) => {
    return req.url().includes("/security/lookup-identifier") && req.method() === "POST";
  });
  await page.getByRole("button", { name: "Lookup" }).click();
  const lookupRequest = await lookupRequestPromise;
  const lookupPayload = JSON.parse(lookupRequest.postData() || "{}");
  expect(lookupPayload.badgeCode).toBe("BADGE-PART-001");
  expect(Object.hasOwn(lookupPayload, "mobile")).toBeFalsy();
  await expect(page.getByText("Avery Carter").first()).toBeVisible();

  await page.locator("#sec-session").selectOption({ index: 1 });
  await page.locator("#sec-building").fill("BLD-A");
  const checkInRequestPromise = page.waitForRequest((req) => {
    return req.url().includes("/security/check-in") && req.method() === "POST";
  });
  await page.getByRole("button", { name: "Check In" }).click();
  const checkInRequest = await checkInRequestPromise;
  const checkInPayload = JSON.parse(checkInRequest.postData() || "{}");
  expect(checkInPayload.buildingCode).toBe("BLD-A");
  expect(Object.hasOwn(checkInPayload, "overrideReason")).toBeFalsy();
  await expect(page.locator("footer.status")).toContainText(/Check-in recorded\.|ANTI_PASSBACK_BLOCKED/);

  const statusText = await page.locator("footer.status").textContent();
  if ((statusText || "").includes("ANTI_PASSBACK_BLOCKED")) {
    await page.locator("#sec-override").fill("Integration test override");
    const overrideRequestPromise = page.waitForRequest((req) => {
      return req.url().includes("/security/check-in") && req.method() === "POST";
    });
    await page.getByRole("button", { name: "Check In" }).click();
    const overrideRequest = await overrideRequestPromise;
    const overridePayload = JSON.parse(overrideRequest.postData() || "{}");
    expect(overridePayload.overrideReason).toBe("Integration test override");
    await expect(page.locator("footer.status")).toContainText("Check-in recorded.");
  }
});

test("facilities class/session create and update via UI datetime-local inputs", async ({ page }) => {
  test.setTimeout(180_000);

  await page.goto(webUrl);
  await page.locator("#username").fill("facilities1");
  await page.locator("#password").fill("continuum12345");
  await page.getByRole("button", { name: "Sign In" }).click();

  await page.getByRole("button", { name: "Facilities" }).click();

  const unique = Date.now();
  const classCode = `CLS-E2E-${unique}`;

  await page.locator("#fac-new-class-code").fill(classCode);
  await page.locator("#fac-new-class-title").fill("E2E Class");
  await page.locator("#fac-new-class-desc").fill("E2E class description");
  await page.locator("#fac-new-class-building").fill("BLD-E2E");
  await page.locator("#fac-new-class-open").fill("2030-01-01T09:00");
  await page.locator("#fac-new-class-close").fill("2030-01-01T17:00");

  const classCreateResponsePromise = page.waitForResponse((resp) => {
    return resp.url().includes("/facilities/classes") && resp.request().method() === "POST";
  });
  await page.getByRole("button", { name: "Create Class" }).click();
  const classCreateResponse = await classCreateResponsePromise;
  expect(classCreateResponse.status()).toBe(201);
  const classCreateBody = await classCreateResponse.json();
  const classId = classCreateBody.classItem.id;
  await expect(page.locator("footer.status")).toContainText("Class created.");

  await page.locator("#fac-new-session-class").fill(classId);
  await page.locator("#fac-new-session-start").fill("2030-01-02T10:00");
  await page.locator("#fac-new-session-end").fill("2030-01-02T11:00");
  await page.locator("#fac-new-session-quota").fill("20");

  const sessionCreateResponsePromise = page.waitForResponse((resp) => {
    return resp.url().includes("/facilities/sessions") && resp.request().method() === "POST";
  });
  await page.getByRole("button", { name: "Create Session" }).click();
  const sessionCreateResponse = await sessionCreateResponsePromise;
  expect(sessionCreateResponse.status()).toBe(201);
  await expect(page.locator("footer.status")).toContainText("Session created.");

  await page.locator(".history-list .item.selectable", { hasText: classCode }).first().click();
  await page.locator("#fac-class-title").fill("E2E Class Updated");
  await page.locator("#fac-class-open").fill("2030-01-01T08:30");
  await page.locator("#fac-class-close").fill("2030-01-01T17:30");
  await page.getByRole("button", { name: "Save Class" }).click();
  await expect(page.locator("footer.status")).toContainText("Class updated.");

  await page.locator("#fac-session-start").fill("2030-01-02T10:30");
  await page.locator("#fac-session-end").fill("2030-01-02T11:30");
  await page.getByRole("button", { name: "Save Session" }).click();
  await expect(page.locator("footer.status")).toContainText("Session updated.");
});
