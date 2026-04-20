<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let moderationQueue = [];
  let moderationAction = { caseId: "", action: "hidden", note: "" };

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadModeration();
  }

  async function loadModeration() {
    try {
      const res = await apiRequest(apiBase, "/community/moderation/queue", { method: "GET" });
      moderationQueue = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function moderate() {
    try {
      await apiRequest(apiBase, `/community/moderation/${moderationAction.caseId}/action`, {
        method: "POST",
        body: JSON.stringify({ action: moderationAction.action, note: moderationAction.note })
      });
      moderationAction = { caseId: "", action: "hidden", note: "" };
      await loadModeration();
      dispatch("status", { message: "Moderation action saved." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Moderation Queue</h2>
  <div class="list">
    {#each moderationQueue as item}
      <article class="item">
        <strong>{item.target_type} · {item.target_id}</strong>
        <small>Status: {item.status} · Reports: {item.report_count}</small>
        {#if item.content_author}
          <small>Author: {item.content_author}</small>
        {/if}
        {#if item.content_preview}
          <p class="preview">{item.content_preview}</p>
        {:else}
          <p class="preview muted">Content not available.</p>
        {/if}
        <button on:click={() => (moderationAction = { ...moderationAction, caseId: item.id })}>Select</button>
      </article>
    {/each}
  </div>

  <h3>Apply Action</h3>
  <label for="mod-case-id">Case ID</label>
  <input id="mod-case-id" bind:value={moderationAction.caseId} />
  <label for="mod-action">Action</label>
  <select id="mod-action" bind:value={moderationAction.action}>
    <option value="hidden">hidden</option>
    <option value="restored">restored</option>
    <option value="escalated">escalated</option>
  </select>
  <label for="mod-note">Note</label>
  <input id="mod-note" bind:value={moderationAction.note} />
  <div class="form-actions">
    <button on:click={moderate}>Apply</button>
  </div>
</section>

<style>
  .preview {
    margin: 0.25rem 0;
    line-height: 1.45;
    white-space: pre-wrap;
  }
</style>
