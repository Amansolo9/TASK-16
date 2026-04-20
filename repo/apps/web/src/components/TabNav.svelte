<script>
  import { createEventDispatcher } from "svelte";

  export let activeTab = "dashboard";
  export let currentUser;

  const dispatch = createEventDispatcher();

  function hasRole(role) {
    return currentUser?.roles?.includes(role);
  }

  function canView(tab) {
    if (tab === "facilities") return hasRole("facilities_admin");
    if (tab === "searchterms") return hasRole("facilities_admin");
    if (tab === "accounts") return hasRole("facilities_admin");
    if (tab === "security") return hasRole("security_officer") || hasRole("reviewer") || hasRole("facilities_admin");
    if (tab === "moderation") return hasRole("moderator");
    return true;
  }

  const tabs = ["dashboard", "registration", "community", "assets", "facilities", "searchterms", "accounts", "security", "moderation"];
  const labels = {
    dashboard: "Dashboard",
    registration: "Registration",
    community: "Community",
    assets: "Assets",
    facilities: "Facilities",
    searchterms: "Search Terms",
    accounts: "Accounts",
    security: "Security",
    moderation: "Moderation"
  };
</script>

<nav class="tabs">
  {#each tabs as tab}
    {#if canView(tab)}
      <button class:active={activeTab === tab} on:click={() => dispatch("change", { tab })}>
        {labels[tab] || (tab[0].toUpperCase() + tab.slice(1))}
      </button>
    {/if}
  {/each}
</nav>
