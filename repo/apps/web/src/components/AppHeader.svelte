<script>
  export let currentUser;
  export let onLogout = () => {};
</script>

<header class="topbar">
  <div>
    <h1>Continuum Learning Center</h1>
    <p>Offline Operations Console</p>
  </div>
  {#if currentUser}
    <div class="identity">
      <span>{currentUser.displayName} ({currentUser.username})</span>
      <button type="button" on:click={onLogout}>Log out</button>
    </div>
  {/if}
</header>
