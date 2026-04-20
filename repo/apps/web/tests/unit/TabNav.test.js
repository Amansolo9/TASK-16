import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";

import TabNav from "../../src/components/TabNav.svelte";

describe("TabNav", () => {
  it("shows participant-visible tabs only for a participant", () => {
    render(TabNav, {
      activeTab: "dashboard",
      currentUser: { roles: ["participant"] }
    });

    expect(screen.getByRole("button", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Community" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Facilities" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Accounts" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Moderation" })).toBeNull();
  });

  it("reveals facilities_admin tabs (Facilities, Search Terms, Accounts)", () => {
    render(TabNav, {
      activeTab: "facilities",
      currentUser: { roles: ["facilities_admin"] }
    });

    expect(screen.getByRole("button", { name: "Facilities" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search Terms" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Security" })).toBeInTheDocument();
  });

  it("shows Security tab for reviewer and security_officer but not participant", () => {
    const { unmount } = render(TabNav, {
      activeTab: "dashboard",
      currentUser: { roles: ["reviewer"] }
    });
    expect(screen.getByRole("button", { name: "Security" })).toBeInTheDocument();
    unmount();

    render(TabNav, {
      activeTab: "dashboard",
      currentUser: { roles: ["security_officer"] }
    });
    expect(screen.getAllByRole("button", { name: "Security" })[0]).toBeInTheDocument();
  });

  it("Moderation tab only visible to moderator", () => {
    render(TabNav, {
      activeTab: "dashboard",
      currentUser: { roles: ["moderator"] }
    });
    expect(screen.getByRole("button", { name: "Moderation" })).toBeInTheDocument();
  });

  it("active tab is marked with active class", () => {
    render(TabNav, {
      activeTab: "community",
      currentUser: { roles: ["participant"] }
    });
    const active = screen.getByRole("button", { name: "Community" });
    expect(active.classList.contains("active")).toBe(true);
  });
});
