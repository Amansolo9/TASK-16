<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;

  const dispatch = createEventDispatcher();

  let form = {
    username: "",
    displayName: "",
    mobile: "",
    password: "",
    confirmPassword: ""
  };
  let loading = false;
  let submitted = false;

  async function submitSignup() {
    loading = true;
    try {
      await apiRequest(apiBase, "/auth/signup", {
        method: "POST",
        body: JSON.stringify(form)
      });
      submitted = true;
      dispatch("status", { message: "Signup request submitted. Awaiting admin approval." });
    } catch (error) {
      dispatch("status", { message: error.message });
    } finally {
      loading = false;
    }
  }

  function backToSignIn() {
    dispatch("back");
  }
</script>

<section class="panel auth-panel">
  <h2>Create Account</h2>
  <p class="muted">Submit your request. A facilities administrator must approve and assign at least one role before login is enabled.</p>

  {#if !submitted}
    <div class="form-stack">
      <div class="field">
        <label for="signup-username">Username</label>
        <input id="signup-username" bind:value={form.username} placeholder="username" />
      </div>
      <div class="field">
        <label for="signup-display-name">Display name</label>
        <input id="signup-display-name" bind:value={form.displayName} placeholder="Full name" />
      </div>
      <div class="field">
        <label for="signup-mobile">Mobile</label>
        <input id="signup-mobile" bind:value={form.mobile} placeholder="Identifier only" />
      </div>
      <div class="field">
        <label for="signup-password">Password</label>
        <input id="signup-password" bind:value={form.password} type="password" placeholder="At least 12 characters" />
      </div>
      <div class="field">
        <label for="signup-confirm-password">Confirm password</label>
        <input id="signup-confirm-password" bind:value={form.confirmPassword} type="password" placeholder="Re-enter password" />
      </div>
      <div class="form-actions">
        <button type="button" disabled={loading} on:click={submitSignup}>{loading ? "Submitting..." : "Submit Request"}</button>
        <button type="button" class="ghost" on:click={backToSignIn}>Back to Sign In</button>
      </div>
    </div>
  {:else}
    <div class="signup-card">
      <h3>Request submitted</h3>
      <p>Your account is now pending approval. Please contact a facilities administrator if approval is delayed.</p>
      <button type="button" on:click={backToSignIn}>Return to Sign In</button>
    </div>
  {/if}
</section>

<style>
  .field {
    display: grid;
    gap: 0.35rem;
  }

  .signup-card {
    border: 1px solid #d6e8e7;
    border-radius: 12px;
    padding: 1rem;
    background: #f8fdfc;
    margin-top: 0.8rem;
    display: grid;
    gap: 0.65rem;
  }

  h3 {
    margin: 0;
    font-size: 1rem;
    color: #1c5651;
  }

  p {
    margin: 0;
  }
</style>
