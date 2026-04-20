<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;

  const dispatch = createEventDispatcher();

  let username = "";
  let password = "";
  let loading = false;

  async function login() {
    loading = true;
    try {
      await apiRequest(apiBase, "/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      const me = await apiRequest(apiBase, "/auth/me", { method: "GET" });
      dispatch("authenticated", me);
      dispatch("status", { message: `Welcome ${me.displayName}` });
    } catch (error) {
      dispatch("status", { message: error.message });
    } finally {
      loading = false;
    }
  }

  function openSignup() {
    dispatch("navigateSignup");
  }
</script>

<section class="panel auth-panel">
  <h2>Local Sign In</h2>
  <p class="muted">Use your onsite credentials to access class registration, facilities, security, and moderation tools.</p>

  <div class="form-stack">
    <div class="field">
      <label for="username">Username</label>
      <input id="username" bind:value={username} placeholder="username" />
    </div>

    <div class="field">
      <label for="password">Password</label>
      <input id="password" bind:value={password} type="password" placeholder="password" />
    </div>

    <div class="row auth-actions">
      <button disabled={loading} on:click={login}>{loading ? "Signing in..." : "Sign In"}</button>
      <button class="ghost" type="button" on:click={openSignup}>Go to Sign-Up</button>
    </div>
  </div>

</section>

<style>
  .form-stack {
    display: grid;
    gap: 0.9rem;
    margin-top: 0.75rem;
  }

  .field {
    display: grid;
    gap: 0.35rem;
  }

  .auth-actions {
    margin-top: 0.35rem;
  }

</style>
