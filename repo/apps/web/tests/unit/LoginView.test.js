import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/svelte";

import LoginView from "../../src/components/LoginView.svelte";

function jsonResponse(body, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

describe("LoginView", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the sign in form with expected fields and buttons", () => {
    render(LoginView, { apiBase: "http://api.test" });
    expect(screen.getByLabelText("Username")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Go to Sign-Up" })).toBeEnabled();
  });

  it("issues login + /auth/me requests when submitting valid credentials", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ id: "u1", username: "admin", displayName: "Admin", roles: ["participant"] }));
    vi.stubGlobal("fetch", fetchMock);

    render(LoginView, { apiBase: "http://api.test" });

    await fireEvent.input(screen.getByLabelText("Username"), { target: { value: "admin" } });
    await fireEvent.input(screen.getByLabelText("Password"), { target: { value: "adminpass1234" } });
    await fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [[loginUrl, loginOptions], [meUrl, meOptions]] = fetchMock.mock.calls;
    expect(loginUrl).toBe("http://api.test/auth/login");
    expect(loginOptions.method).toBe("POST");
    expect(loginOptions.credentials).toBe("include");
    const body = JSON.parse(loginOptions.body);
    expect(body).toEqual({ username: "admin", password: "adminpass1234" });
    expect(meUrl).toBe("http://api.test/auth/me");
    expect(meOptions.method).toBe("GET");
  });

  it("does not issue /auth/me when login fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "INVALID_CREDENTIALS" }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    render(LoginView, { apiBase: "http://api.test" });

    await fireEvent.input(screen.getByLabelText("Username"), { target: { value: "admin" } });
    await fireEvent.input(screen.getByLabelText("Password"), { target: { value: "wrong" } });
    await fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe("http://api.test/auth/login");
  });

  it("disables the sign-in button while a login request is pending", async () => {
    let resolveLogin;
    const fetchMock = vi.fn().mockImplementation(
      () => new Promise((resolve) => {
        resolveLogin = () => resolve(jsonResponse({ ok: true }));
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(LoginView, { apiBase: "http://api.test" });
    await fireEvent.input(screen.getByLabelText("Username"), { target: { value: "admin" } });
    await fireEvent.input(screen.getByLabelText("Password"), { target: { value: "adminpass1234" } });
    await fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await vi.waitFor(() => {
      expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled();
    });

    resolveLogin();
  });
});
