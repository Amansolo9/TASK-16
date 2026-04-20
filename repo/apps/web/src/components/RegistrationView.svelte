<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let registrationCatalog = [];
  let myRegistrations = [];
  let directoryQuery = "";
  let directoryResults = [];

  let registrationMode = "individual";
  let selectedSessionId = "";
  let selectedAdvisorId = "";
  let selectedTeamForRegistration = "";
  let eligibility = null;

  let teamName = "";
  let myTeams = [];
  let myInvites = [];
  let selectedTeamId = "";
  let teamOutgoingInvites = [];
  let loadedInviteTeamId = "";
  let directoryLoading = false;
  let directorySearched = false;
  let inviteLoadingByUser = {};
  let pendingAdvisorRequests = [];

  let eligibilityTimer = null;

  const eligibilityMessages = {
    MISSING_SESSION_ID: "Please select a session.",
    SESSION_NOT_FOUND: "Selected session was not found.",
    WINDOW_NOT_OPEN: "Registration is not open yet for this session.",
    WINDOW_CLOSED: "Registration is closed for this session.",
    SEAT_QUOTA_REACHED: "Session quota is full.",
    DUPLICATE_REGISTRATION: "You are already registered for this session.",
    OVERLAPPING_SESSION: "You already have a conflicting session.",
    TEAM_ID_REQUIRED: "Please select a team for team registration.",
    TEAM_NOT_FOUND: "Selected team does not exist.",
    TEAM_UNAUTHORIZED_ACTOR: "Only team owners/managers can submit team registrations.",
    TEAM_HAS_NO_MEMBERS: "Selected team has no members.",
    TEAM_DUPLICATE_REGISTRATION: "This team is already registered for the selected session.",
    TEAM_MEMBER_ALREADY_REGISTERED: "One or more team members are already registered for this session.",
    TEAM_OVERLAPPING_SESSION: "One or more team members have conflicting sessions.",
    TEAM_SEAT_QUOTA_REACHED: "Session does not have enough seats for the entire team.",
    ADVISOR_ROLE_REQUIRED: "Advisor must have staff/reviewer role."
  };

  function hasRole(role) {
    return currentUser?.roles?.includes(role);
  }

  function isAdvisorCapableUser() {
    return hasRole("staff") || hasRole("reviewer");
  }

  function activeTeamId() {
    return registrationMode === "team" ? selectedTeamForRegistration : null;
  }

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadRegistration();
  }

  $: {
    const triggerKey = `${selectedSessionId}|${registrationMode}|${selectedTeamForRegistration}|${selectedAdvisorId}`;

    if (eligibilityTimer) {
      clearTimeout(eligibilityTimer);
    }

    if (!selectedSessionId || (registrationMode === "team" && !selectedTeamForRegistration)) {
      eligibility = null;
    } else {
      eligibilityTimer = setTimeout(() => {
        runReactiveEligibility();
      }, 300);
    }

    void triggerKey;
  }

  async function loadRegistration() {
    const coreCalls = [
      apiRequest(apiBase, "/registration/catalog", { method: "GET" }),
      apiRequest(apiBase, "/registration/my", { method: "GET" }),
      apiRequest(apiBase, "/registration/teams/my", { method: "GET" }),
      apiRequest(apiBase, "/registration/team-invites/my", { method: "GET" })
    ];

    const [catalogRes, myRes, teamsRes, invitesRes] = await Promise.allSettled(coreCalls);

    registrationCatalog = catalogRes.status === "fulfilled" ? catalogRes.value.items : [];
    myRegistrations = myRes.status === "fulfilled" ? myRes.value.items : [];
    myTeams = teamsRes.status === "fulfilled" ? teamsRes.value.items : [];
    myInvites = invitesRes.status === "fulfilled" ? invitesRes.value.items : [];

    if (catalogRes.status === "rejected") dispatch("status", { message: catalogRes.reason.message });
    if (myRes.status === "rejected") dispatch("status", { message: myRes.reason.message });
    if (teamsRes.status === "rejected") dispatch("status", { message: teamsRes.reason.message });
    if (invitesRes.status === "rejected") dispatch("status", { message: invitesRes.reason.message });

    if (isAdvisorCapableUser()) {
      try {
        const pendingAdvisor = await apiRequest(apiBase, "/registration/advisor-bindings/pending", { method: "GET" });
        pendingAdvisorRequests = pendingAdvisor.items;
      } catch (error) {
        pendingAdvisorRequests = [];
        dispatch("status", { message: error.message });
      }
    } else {
      pendingAdvisorRequests = [];
    }
  }

  async function lookupDirectory() {
    if (!selectedTeamId) {
      dispatch("status", { message: "Select a team before searching for invitees." });
      return;
    }
    if (directoryQuery.trim().length < 2) {
      dispatch("status", { message: "Type at least 2 characters to search." });
      return;
    }

    try {
      directoryLoading = true;
      directorySearched = true;
      const res = await apiRequest(
        apiBase,
        `/registration/directory?teamId=${encodeURIComponent(selectedTeamId)}&query=${encodeURIComponent(directoryQuery)}`,
        { method: "GET" }
      );
      directoryResults = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    } finally {
      directoryLoading = false;
    }
  }

  async function runReactiveEligibility() {
    try {
      eligibility = await apiRequest(apiBase, "/registration/eligibility-check", {
        method: "POST",
        body: JSON.stringify({
          sessionId: selectedSessionId,
          targetType: registrationMode,
          teamId: activeTeamId(),
          advisorId: selectedAdvisorId || null
        })
      });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function submitRegistration() {
    try {
      if (registrationMode === "team") {
        await apiRequest(apiBase, "/registration/team-register", {
          method: "POST",
          body: JSON.stringify({
            teamId: activeTeamId(),
            sessionId: selectedSessionId,
            advisorId: selectedAdvisorId || null
          })
        });
        dispatch("status", { message: "Team registration submitted (pending advisor confirmation)." });
      } else {
        await apiRequest(apiBase, "/registration/register", {
          method: "POST",
          body: JSON.stringify({ sessionId: selectedSessionId, advisorId: selectedAdvisorId || null })
        });
        dispatch("status", { message: "Individual registration submitted (pending advisor confirmation)." });
      }
      await loadRegistration();
      await runReactiveEligibility();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function createTeam() {
    try {
      await apiRequest(apiBase, "/registration/teams", {
        method: "POST",
        body: JSON.stringify({ name: teamName })
      });
      teamName = "";
      await loadRegistration();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function inviteToTeam(invitedUserId) {
    try {
      inviteLoadingByUser = {
        ...inviteLoadingByUser,
        [invitedUserId]: true
      };
      await apiRequest(apiBase, `/registration/teams/${selectedTeamId}/invite`, {
        method: "POST",
        body: JSON.stringify({ invitedUserId })
      });
      dispatch("status", { message: "Invite sent." });
      await loadTeamOutgoingInvites();
    } catch (error) {
      dispatch("status", { message: error.message });
    } finally {
      inviteLoadingByUser = {
        ...inviteLoadingByUser,
        [invitedUserId]: false
      };
    }
  }

  async function loadTeamOutgoingInvites() {
    if (!selectedTeamId) {
      teamOutgoingInvites = [];
      return;
    }
    try {
      const res = await apiRequest(apiBase, `/registration/teams/${selectedTeamId}/invites`, { method: "GET" });
      teamOutgoingInvites = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function cancelTeamInvite(inviteId) {
    try {
      await apiRequest(apiBase, `/registration/teams/${selectedTeamId}/invites/${inviteId}`, {
        method: "DELETE"
      });
      await loadTeamOutgoingInvites();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function isAlreadyInvited(userId) {
    return teamOutgoingInvites.some((invite) => invite.invited_user_id === userId && invite.status === "pending");
  }

  $: if (selectedTeamId && selectedTeamId !== loadedInviteTeamId) {
    loadedInviteTeamId = selectedTeamId;
    loadTeamOutgoingInvites();
    directoryResults = [];
    directorySearched = false;
  }
  $: if (!selectedTeamId) {
    loadedInviteTeamId = "";
    teamOutgoingInvites = [];
  }

  async function acceptInvite(inviteId) {
    try {
      await apiRequest(apiBase, `/registration/teams/invites/${inviteId}/accept`, { method: "POST", body: "{}" });
      await loadRegistration();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function reviewAdvisorRequest(requestItem, action) {
    try {
      const prefix = requestItem.binding_type === "team" ? "/registration/team-advisor-bindings" : "/registration/advisor-bindings";
      await apiRequest(apiBase, `${prefix}/${requestItem.id}/${action}`, {
        method: "POST",
        body: JSON.stringify(action === "reject" ? { reason: "Not aligned with current track." } : {})
      });
      await loadRegistration();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function canCancelRegistration(item) {
    return ["pending_advisor", "confirmed"].includes(item.status);
  }

  function classCodeOf(item) {
    return item?.class_code || item?.code || "UNASSIGNED";
  }

  async function cancelRegistration(item) {
    try {
      const path = item.registration_type === "team"
        ? `/registration/team-registrations/${item.id}/cancel`
        : `/registration/registrations/${item.id}/cancel`;
      await apiRequest(apiBase, path, { method: "POST", body: "{}" });
      dispatch("status", { message: "Registration cancelled." });
      await loadRegistration();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function explainEligibility(eligibilityResult) {
    if (!eligibilityResult) return [];
    if (eligibilityResult.eligible) return ["Eligible to submit."];
    return (eligibilityResult.reasonCodes || []).map((code) => eligibilityMessages[code] || code);
  }
</script>

<section class="panel">
  <h2>Registration Center</h2>
  <div class="grid two">
    <article>
      <h3>Class Sessions</h3>
      <div class="list compact session-list">
        {#each registrationCatalog as session}
          <button type="button" class="item selectable" on:click={() => (selectedSessionId = session.id)}>
            <strong>{classCodeOf(session)} · {session.class_title || "Untitled class"}</strong>
            <p>{new Date(session.starts_at).toLocaleString()} - {new Date(session.ends_at).toLocaleString()}</p>
            <small>Code {classCodeOf(session)} · Quota {session.seat_quota}, Confirmed {session.confirmed_count}, Room {session.room_code || "TBD"}</small>
          </button>
        {/each}
      </div>
    </article>

    <article>
      <h3>Eligibility & Submit</h3>
      <label for="reg-mode">Registration mode</label>
      <select id="reg-mode" bind:value={registrationMode}>
        <option value="individual">Individual</option>
        <option value="team">Team</option>
      </select>

      <label for="reg-session-id">Session ID</label>
      <input id="reg-session-id" bind:value={selectedSessionId} placeholder="session uuid" />

      {#if registrationMode === "team"}
        <label for="reg-team-select">Team for registration</label>
        <select id="reg-team-select" bind:value={selectedTeamForRegistration}>
          <option value="">Select team</option>
          {#each myTeams as team}
            <option value={team.id}>{team.name} ({team.role})</option>
          {/each}
        </select>
      {/if}

      <label for="reg-advisor-id">Advisor (optional user ID)</label>
      <input id="reg-advisor-id" bind:value={selectedAdvisorId} placeholder="advisor uuid" />

      <div class="form-actions">
        <button on:click={runReactiveEligibility}>Refresh Eligibility</button>
        <button on:click={submitRegistration}>Submit Registration</button>
      </div>

      <div class="list compact">
        {#each explainEligibility(eligibility) as line}
          <div class="item"><small>{line}</small></div>
        {/each}
      </div>

      <h3>Directory Lookup</h3>
      <p class="muted">Lookup is invite-scoped. Select a team first, then search by at least 2 characters.</p>
      <div class="form-actions">
        <input bind:value={directoryQuery} placeholder="Search people to invite" />
        <button disabled={directoryLoading || !selectedTeamId} on:click={lookupDirectory}>{directoryLoading ? "Searching..." : "Lookup"}</button>
      </div>
      <div class="list compact">
        {#if directorySearched && directoryResults.length === 0}
          <div class="item"><small>No matching users found.</small></div>
        {/if}
        {#each directoryResults as person}
          <div class="item">
            <strong>{person.display_name}</strong>
            <div class="form-actions">
              <button
                disabled={!selectedTeamId || isAlreadyInvited(person.id) || inviteLoadingByUser[person.id]}
                on:click={() => inviteToTeam(person.id)}
              >
                {inviteLoadingByUser[person.id]
                  ? "Inviting..."
                  : isAlreadyInvited(person.id)
                    ? "Invited"
                    : "Invite"}
              </button>
            </div>
          </div>
        {/each}
      </div>
    </article>
  </div>

  <div class="grid two">
    <article>
      <h3>Teams</h3>
      <div class="form-actions">
        <input bind:value={teamName} placeholder="new team name" />
        <button on:click={createTeam}>Create Team</button>
      </div>
      <label for="reg-team-id">Team</label>
      <select id="reg-team-id" bind:value={selectedTeamId}>
        <option value="">Select team for invitations</option>
        {#each myTeams as team}
          <option value={team.id}>{team.name} ({team.role})</option>
        {/each}
      </select>

      <h3>Selected Invites</h3>
      <div class="list compact">
        {#if selectedTeamId && teamOutgoingInvites.length === 0}
          <div class="item"><small>No invites yet for this team.</small></div>
        {/if}
        {#each teamOutgoingInvites as invite}
          <div class="item">
            <strong>{invite.invited_display_name}</strong>
            <small>{invite.status}</small>
            {#if invite.status === "pending"}
              <div class="form-actions">
                <button class="ghost" on:click={() => cancelTeamInvite(invite.id)}>Remove</button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
      <div class="list compact">
        {#each myTeams as team}
          <div class="item"><strong>{team.name}</strong><small>{team.role}</small></div>
        {/each}
      </div>
    </article>

    <article>
      <h3>My Registrations</h3>
      <div class="list compact">
        {#each myRegistrations as reg}
          <div class="item">
            <strong>{classCodeOf(reg)} · {reg.class_title || "Untitled class"}</strong>
            <small>
              Type: {reg.registration_type}
              {#if reg.team_name} · Team: {reg.team_name}{/if}
              · Status: {reg.status}
              · Advisor: {reg.advisor_status || "none"}
            </small>
            {#if canCancelRegistration(reg)}
              <div class="form-actions">
                <button class="ghost" on:click={() => cancelRegistration(reg)}>Cancel</button>
              </div>
            {/if}
          </div>
        {/each}
      </div>

      <h3>My Team Invites</h3>
      <div class="list compact">
        {#each myInvites as invite}
          <div class="item">
            <strong>{invite.team_name}</strong>
            <small>{invite.status}</small>
            {#if invite.status === "pending"}
              <button on:click={() => acceptInvite(invite.id)}>Accept</button>
            {/if}
          </div>
        {/each}
      </div>

      {#if isAdvisorCapableUser() && pendingAdvisorRequests.length > 0}
        <h3>Advisor Queue</h3>
        {#each pendingAdvisorRequests as requestItem}
          <div class="item">
            <small>{requestItem.binding_type} · {requestItem.id} · requester: {requestItem.requester_name}</small>
            <div class="row">
              <button on:click={() => reviewAdvisorRequest(requestItem, "approve")}>Approve</button>
              <button class="ghost" on:click={() => reviewAdvisorRequest(requestItem, "reject")}>Reject</button>
            </div>
          </div>
        {/each}
      {/if}
    </article>
  </div>
</section>

<style>
  .session-list {
    max-height: 420px;
    overflow: auto;
  }
</style>
