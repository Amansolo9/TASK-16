<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let pendingUsers = [];
  let approvalRolesByUser = {};
  let rejectionReasonByUser = {};

  const approvableRoles = [
    "staff",
    "participant",
    "reviewer",
    "security_officer",
    "facilities_admin",
    "moderator"
  ];

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadPendingUsers();
  }

  async function loadPendingUsers() {
    try {
      const res = await apiRequest(apiBase, "/auth/admin/pending-users", { method: "GET" });
      pendingUsers = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function setRoleSelection(userId, roleKey, checked) {
    const current = new Set(approvalRolesByUser[userId] || []);
    if (checked) current.add(roleKey);
    else current.delete(roleKey);
    approvalRolesByUser = { ...approvalRolesByUser, [userId]: Array.from(current) };
  }

  async function approvePendingUser(userId) {
    try {
      const selectedRoles = approvalRolesByUser[userId] || [];
      await apiRequest(apiBase, `/auth/admin/pending-users/${userId}/approve`, {
        method: "POST",
        body: JSON.stringify({ roles: selectedRoles })
      });
      dispatch("status", { message: "Account approved." });
      await loadPendingUsers();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function rejectPendingUser(userId) {
    try {
      const reason = (rejectionReasonByUser[userId] || "").trim();
      await apiRequest(apiBase, `/auth/admin/pending-users/${userId}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason })
      });
      dispatch("status", { message: "Account request rejected." });
      await loadPendingUsers();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Account Approvals</h2>
  <p class="muted">Approve or reject signup requests. At least one role is required before approval.</p>

  <div class="list">
    {#each pendingUsers as pending}
      <article class="item">
        <strong>{pending.display_name} ({pending.username})</strong>
        <small>{pending.mobile_masked} · Requested {new Date(pending.created_at).toLocaleString()}</small>

        <p class="muted">Assign roles</p>
        <div class="row wrap">
          {#each approvableRoles as roleKey}
            <label class="inline-check">
              <input
                type="checkbox"
                checked={(approvalRolesByUser[pending.id] || []).includes(roleKey)}
                on:change={(e) => setRoleSelection(pending.id, roleKey, e.currentTarget.checked)}
              />
              <span>{roleKey}</span>
            </label>
          {/each}
        </div>

        <label for={`reject-${pending.id}`}>Reject reason</label>
        <input
          id={`reject-${pending.id}`}
          value={rejectionReasonByUser[pending.id] || ""}
          on:input={(e) => {
            rejectionReasonByUser = {
              ...rejectionReasonByUser,
              [pending.id]: e.currentTarget.value
            };
          }}
          placeholder="Reason required to reject"
        />

        <div class="form-actions">
          <button on:click={() => approvePendingUser(pending.id)}>Approve</button>
          <button class="ghost" on:click={() => rejectPendingUser(pending.id)}>Reject</button>
        </div>
      </article>
    {/each}
  </div>
</section>

<style>
  .inline-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.15rem 0.35rem;
    border: 1px solid #e0eceb;
    border-radius: 999px;
    font-size: 0.8rem;
    background: #fbfffe;
  }

  .inline-check input {
    width: auto;
    min-height: auto;
    margin: 0;
  }
</style>
