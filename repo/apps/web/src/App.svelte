<script>
  import { apiRequest, resolveApiBase } from "./lib/http.js";
  import AppHeader from "./components/AppHeader.svelte";
  import TabNav from "./components/TabNav.svelte";
  import LoginView from "./components/LoginView.svelte";
  import SignupView from "./components/SignupView.svelte";
  import DashboardView from "./components/DashboardView.svelte";
import RegistrationView from "./components/RegistrationView.svelte";
import AssetsView from "./components/AssetsView.svelte";
import FacilitiesView from "./components/FacilitiesView.svelte";
import SearchTermsView from "./components/SearchTermsView.svelte";
import AccountApprovalView from "./components/AccountApprovalView.svelte";
import SecurityView from "./components/SecurityView.svelte";
  import CommunityView from "./components/CommunityView.svelte";
  import ModerationView from "./components/ModerationView.svelte";

  const apiBase = resolveApiBase();

  let currentUser = null;
  let activeTab = "dashboard";
  let authView = "signin";
  let statusMessage = "";

  function hasRole(role) {
    return currentUser?.roles?.includes(role);
  }

  async function loadSession() {
    try {
      currentUser = await apiRequest(apiBase, "/auth/me", { method: "GET" });
      statusMessage = `Welcome ${currentUser.displayName}`;
    } catch {
      currentUser = null;
    }
  }

  async function logout() {
    await apiRequest(apiBase, "/auth/logout", { method: "POST", body: "{}" });
    currentUser = null;
    authView = "signin";
    activeTab = "dashboard";
    statusMessage = "Logged out.";
  }

  function onStatus(event) {
    statusMessage = event.detail.message;
  }

  loadSession();
</script>

<main class="shell">
  <AppHeader {currentUser} onLogout={logout} />

  {#if !currentUser}
    {#if authView === "signin"}
      <LoginView
        {apiBase}
        on:authenticated={(e) => {
          currentUser = e.detail;
          authView = "signin";
        }}
        on:navigateSignup={() => (authView = "signup")}
        on:status={onStatus}
      />
    {:else}
      <SignupView {apiBase} on:back={() => (authView = "signin")} on:status={onStatus} />
    {/if}
  {:else}
    <TabNav {currentUser} {activeTab} on:change={(e) => (activeTab = e.detail.tab)} />

    {#if activeTab === "dashboard"}
      <DashboardView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "registration"}
      <RegistrationView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "community"}
      <CommunityView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "assets"}
      <AssetsView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "facilities" && hasRole("facilities_admin")}
      <FacilitiesView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "searchterms" && hasRole("facilities_admin")}
      <SearchTermsView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "accounts" && hasRole("facilities_admin")}
      <AccountApprovalView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "security" && (hasRole("security_officer") || hasRole("reviewer") || hasRole("facilities_admin"))}
      <SecurityView {apiBase} {currentUser} on:status={onStatus} />
    {/if}

    {#if activeTab === "moderation" && hasRole("moderator")}
      <ModerationView {apiBase} {currentUser} on:status={onStatus} />
    {/if}
  {/if}

  {#if statusMessage}
    <footer class="status">{statusMessage}</footer>
  {/if}
</main>

<style>
  :global(body) {
    --space-1: 0.25rem;
    --space-2: 0.5rem;
    --space-3: 0.75rem;
    --space-4: 1rem;
    --space-5: 1.25rem;
    margin: 0;
    font-family: "Trebuchet MS", "Gill Sans", sans-serif;
    background: radial-gradient(circle at 10% 0%, #dff2ec 0%, #f8fbff 38%, #eef6ff 100%);
    color: #0e2f2f;
  }

  .shell {
    max-width: 1200px;
    margin: 0 auto;
    padding: 1rem 1rem 5rem;
  }

  :global(.topbar) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  :global(.topbar h1) {
    margin: 0;
    font-size: 1.7rem;
  }

  :global(.topbar p) {
    margin: 0.2rem 0 0;
    color: #336a67;
  }

  :global(.identity) {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.95rem;
  }

  :global(.tabs) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  :global(.tabs button) {
    border-radius: 999px;
    border: 1px solid #6ca39a;
    background: white;
    color: #1b5754;
    padding: 0.45rem 0.9rem;
  }

  :global(.tabs button.active) {
    background: linear-gradient(120deg, #1f7f70, #1f5f85);
    color: white;
    border-color: transparent;
  }

  :global(.panel) {
    background: rgba(255, 255, 255, 0.9);
    border: 1px solid #d2e6e4;
    border-radius: 16px;
    padding: var(--space-5);
    box-shadow: 0 12px 30px rgba(12, 61, 59, 0.08);
    margin-bottom: 1rem;
  }

  :global(.auth-panel) {
    max-width: 460px;
    margin: 3rem auto 0;
  }

  :global(.grid) {
    display: grid;
    gap: 1rem;
  }

  :global(.grid.two) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  :global(.row) {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    margin-top: var(--space-3);
    flex-wrap: wrap;
  }

  :global(.form-stack) {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  :global(.form-actions) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  :global(.row.wrap) {
    flex-wrap: wrap;
  }

  :global(label) {
    display: block;
    font-size: 0.85rem;
    margin: var(--space-1) 0 var(--space-2);
    color: #3e6361;
    font-weight: 600;
  }

  :global(input),
  :global(textarea),
  :global(select),
  :global(button) {
    font: inherit;
  }

  :global(input),
  :global(textarea),
  :global(select) {
    width: 100%;
    min-height: 2.25rem;
    padding: 0.56rem 0.68rem;
    border-radius: 10px;
    border: 1px solid #bfd8d5;
    background: #fbffff;
    box-sizing: border-box;
  }

  :global(.row input),
  :global(.row select),
  :global(.row textarea) {
    flex: 1 1 180px;
    min-width: 0;
  }

  :global(textarea) {
    resize: vertical;
  }

  :global(button) {
    border: none;
    border-radius: 10px;
    background: #1f7f70;
    color: white;
    min-height: 1.9rem;
    padding: 0.36rem 0.68rem;
    cursor: pointer;
    width: auto;
    line-height: 1;
    white-space: nowrap;
  }

  :global(button.ghost) {
    background: #eaf4f3;
    color: #1f5f59;
  }

  :global(.list) {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-3);
  }

  :global(.list.compact) {
    max-height: 260px;
    overflow: auto;
  }

  :global(.item) {
    border: 1px solid #d6e8e7;
    border-radius: 10px;
    padding: 0.75rem;
    background: #fbfffe;
  }

  :global(.item p) {
    margin: 0.3rem 0;
  }

  :global(.item small) {
    color: #4a6f6d;
  }

  :global(.item.selectable) {
    cursor: pointer;
    text-align: left;
    width: 100%;
  }

  :global(.muted) {
    color: #4a6f6d;
    font-size: 0.9rem;
  }

  .status {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    background: #0f4642;
    color: white;
    padding: 0.6rem 1rem;
    text-align: center;
  }

  :global(pre) {
    white-space: pre-wrap;
    word-break: break-word;
    background: #eff8f7;
    border-radius: 10px;
    padding: 0.75rem;
    margin: 0;
  }

  @media (max-width: 900px) {
    :global(.grid.two) {
      grid-template-columns: 1fr;
    }
  }
</style>
