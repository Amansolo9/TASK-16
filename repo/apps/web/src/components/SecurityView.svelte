<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let lookup = { badgeCode: "", mobile: "" };
  let lookupUser = null;
  let lookupCandidates = [];
  let eligibleSessions = [];
  let securitySelectedSession = "";
  let securityBuildingCode = "";
  let overrideReason = "";
  let activeLedger = [];
  let securityExceptions = [];
  let annotationByLedger = {};

  function hasRole(role) {
    return currentUser?.roles?.includes(role);
  }

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadSecurity();
  }

  async function loadSecurity() {
    try {
      const tasks = [apiRequest(apiBase, "/security/exceptions", { method: "GET" })];
      if (hasRole("security_officer")) {
        tasks.unshift(apiRequest(apiBase, "/security/active-ledger", { method: "GET" }));
      }

      const results = await Promise.all(tasks);
      if (hasRole("security_officer")) {
        activeLedger = results[0].items;
        securityExceptions = results[1].items;
      } else {
        activeLedger = [];
        securityExceptions = results[0].items;
      }
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function identifyUser() {
    try {
      lookupCandidates = [];
      const payload = {};
      const badgeCode = String(lookup.badgeCode || "").trim();
      const mobile = String(lookup.mobile || "").trim();
      if (badgeCode) payload.badgeCode = badgeCode;
      if (mobile) payload.mobile = mobile;

      const res = await apiRequest(apiBase, "/security/lookup-identifier", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      lookupUser = res.user;
      const sessions = await apiRequest(apiBase, `/security/eligible-sessions/${lookupUser.id}`, { method: "GET" });
      eligibleSessions = sessions.items;
    } catch (error) {
      const ambiguous = error?.payload?.error === "IDENTIFIER_AMBIGUOUS";
      if (ambiguous) {
        lookupUser = null;
        eligibleSessions = [];
        lookupCandidates = error.payload.candidates || [];
        dispatch("status", { message: "Multiple users match this mobile. Select a candidate or use badge code." });
        return;
      }
      dispatch("status", { message: error.message });
    }
  }

  async function selectLookupCandidate(candidate) {
    lookupUser = candidate;
    lookupCandidates = [];
    securitySelectedSession = "";
    try {
      const sessions = await apiRequest(apiBase, `/security/eligible-sessions/${candidate.id}`, { method: "GET" });
      eligibleSessions = sessions.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function checkIn() {
    try {
      const payload = {
        userId: lookupUser.id,
        sessionId: securitySelectedSession,
        buildingCode: String(securityBuildingCode || "").trim()
      };
      const reason = String(overrideReason || "").trim();
      if (reason) {
        payload.overrideReason = reason;
      }

      await apiRequest(apiBase, "/security/check-in", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      dispatch("status", { message: "Check-in recorded." });
      overrideReason = "";
      await loadSecurity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function checkOut(ledgerId) {
    try {
      await apiRequest(apiBase, "/security/check-out", {
        method: "POST",
        body: JSON.stringify({ ledgerId })
      });
      await loadSecurity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function annotateLedger(ledgerId) {
    const note = String(annotationByLedger[ledgerId] || "").trim();
    if (!note) {
      dispatch("status", { message: "Annotation note is required." });
      return;
    }

    try {
      await apiRequest(apiBase, `/security/ledger/${ledgerId}/annotate`, {
        method: "POST",
        body: JSON.stringify({ note })
      });
      annotationByLedger = { ...annotationByLedger, [ledgerId]: "" };
      dispatch("status", { message: "Ledger annotation added." });
      await loadSecurity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Security Entry Control</h2>
  <div class="grid two">
    <article>
      <h3>Lookup by Badge or Mobile</h3>
      {#if hasRole("security_officer")}
        <label for="sec-badge">Badge Code</label>
        <input id="sec-badge" bind:value={lookup.badgeCode} placeholder="BADGE-XXXX" />
        <label for="sec-mobile">Mobile</label>
        <input id="sec-mobile" bind:value={lookup.mobile} placeholder="5551110001" />
        <div class="form-actions">
          <button on:click={identifyUser}>Lookup</button>
        </div>
        {#if lookupCandidates.length > 0}
          <div class="list compact">
            {#each lookupCandidates as candidate}
              <div class="item">
                <strong>{candidate.display_name}</strong>
                <small>{candidate.mobile_masked} · {candidate.badge_code || "No badge"}</small>
                <div class="form-actions">
                  <button class="ghost" on:click={() => selectLookupCandidate(candidate)}>Use This User</button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
        {#if lookupUser}
          <p><strong>{lookupUser.display_name}</strong> · {lookupUser.mobile_masked}</p>
          <label for="sec-session">Session</label>
          <select id="sec-session" bind:value={securitySelectedSession}>
            <option value="">Select session</option>
            {#each eligibleSessions as session}
              <option value={session.session_id}>{session.code} - {session.title}</option>
            {/each}
          </select>
          <label for="sec-building">Building Code</label>
          <input id="sec-building" bind:value={securityBuildingCode} placeholder="BLD-A" />
          <label for="sec-override">Override Reason (optional)</label>
          <input id="sec-override" bind:value={overrideReason} placeholder="Required for anti-passback bypass" />
          <div class="form-actions">
            <button on:click={checkIn}>Check In</button>
          </div>
        {/if}
      {:else}
        <p class="muted">Read-only mode: your role can query exceptions but cannot check in/out participants.</p>
      {/if}
    </article>

    <article>
      <h3>Active Check-ins</h3>
      <div class="list compact">
        {#each activeLedger as entry}
          <div class="item">
            <strong>{entry.display_name} · {entry.class_title}</strong>
            <small>{new Date(entry.checkin_at).toLocaleString()} · {entry.building_code}</small>
            <div class="form-actions">
              <button on:click={() => checkOut(entry.id)}>Check Out</button>
              <input
                value={annotationByLedger[entry.id] || ""}
                placeholder="Add note"
                on:input={(event) => {
                  annotationByLedger = { ...annotationByLedger, [entry.id]: event.currentTarget.value };
                }}
              />
              <button class="ghost" on:click={() => annotateLedger(entry.id)}>Annotate</button>
            </div>
          </div>
        {/each}
      </div>

      <h3>Exceptions</h3>
      <div class="list compact">
        {#each securityExceptions as ex}
          <div class="item">
            <strong>{ex.exception_type}</strong>
            <small>{new Date(ex.created_at).toLocaleString()} · {ex.building_code || "n/a"}</small>
          </div>
        {/each}
      </div>
    </article>
  </div>
</section>
