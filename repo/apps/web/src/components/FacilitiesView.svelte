<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let rooms = [];
  let catalogSessions = [];
  let selectedCatalogSessionId = "";
  let selectedRoomId = "";
  let roomHistory = [];

  let classForm = {
    classId: "",
    code: "",
    title: "",
    description: "",
    buildingCode: "",
    registrationOpenAt: "",
    registrationCloseAt: ""
  };

  let newClassForm = {
    code: "",
    title: "",
    description: "",
    buildingCode: "",
    registrationOpenAt: "",
    registrationCloseAt: ""
  };

  let sessionForm = {
    sessionId: "",
    roomId: "",
    startsAt: "",
    endsAt: "",
    seatQuota: ""
  };

  let newSessionForm = {
    classId: "",
    roomId: "",
    startsAt: "",
    endsAt: "",
    seatQuota: ""
  };

  let roomForm = {
    buildingCode: "",
    floorCode: "",
    roomCode: "",
    capacity: 40,
    equipment: "",
    accessibilityNotes: "",
    availabilityTags: "available"
  };

  let csvText = "";
  let importMode = "partial_accept";
  let lastImportJobId = "";
  let importErrors = [];

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadFacilities();
  }

  async function loadFacilities() {
    try {
      const [roomsRes, catalogRes] = await Promise.all([
        apiRequest(apiBase, "/facilities/rooms", { method: "GET" }),
        apiRequest(apiBase, "/registration/catalog", { method: "GET" })
      ]);
      rooms = roomsRes.items;
      catalogSessions = catalogRes.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function isoLocalString(value) {
    if (!value) return "";
    return String(value).slice(0, 16);
  }

  function localDateTimeToIso(value) {
    const normalized = String(value || "").trim();
    if (!normalized) return null;
    const parsed = new Date(normalized);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  }

  function classCodeOf(item) {
    return item?.class_code || item?.code || "UNASSIGNED";
  }

  function selectCatalogSession(session) {
    selectedCatalogSessionId = session.id;
    classForm = {
      classId: session.class_id,
      code: session.class_code || "",
      title: session.class_title || "",
      description: session.description || "",
      buildingCode: session.building_code || "",
      registrationOpenAt: isoLocalString(session.registration_open_at),
      registrationCloseAt: isoLocalString(session.registration_close_at)
    };
    sessionForm = {
      sessionId: session.id,
      roomId: session.room_id || "",
      startsAt: isoLocalString(session.starts_at),
      endsAt: isoLocalString(session.ends_at),
      seatQuota: session.seat_quota || ""
    };
  }

  async function saveRoom() {
    try {
      const body = {
        ...roomForm,
        capacity: Number(roomForm.capacity),
        availabilityTags: roomForm.availabilityTags.split("|").map((item) => item.trim()).filter(Boolean)
      };
      await apiRequest(apiBase, "/facilities/rooms", { method: "POST", body: JSON.stringify(body) });
      await loadFacilities();
      dispatch("status", { message: "Room saved." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function importCsv() {
    try {
      const res = await apiRequest(apiBase, "/facilities/rooms/import", {
        method: "POST",
        body: JSON.stringify({ csvText, mode: importMode })
      });
      lastImportJobId = res.jobId;
      await loadImportErrors();
      await loadFacilities();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function loadImportErrors() {
    if (!lastImportJobId) return;
    const res = await apiRequest(apiBase, `/facilities/rooms/import/${lastImportJobId}/errors`, { method: "GET" });
    importErrors = res.items;
  }

  function exportCsv() {
    window.open(`${apiBase}/facilities/rooms/export`, "_blank");
  }

  async function loadRoomHistory(roomId) {
    try {
      selectedRoomId = roomId;
      const res = await apiRequest(apiBase, `/facilities/rooms/${roomId}/history`, { method: "GET" });
      roomHistory = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deleteRoom(roomId) {
    try {
      await apiRequest(apiBase, `/facilities/rooms/${roomId}`, { method: "DELETE" });
      if (selectedRoomId === roomId) {
        selectedRoomId = "";
        roomHistory = [];
      }
      await loadFacilities();
      dispatch("status", { message: "Room removed." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveClass() {
    try {
      if (!classForm.classId) {
        dispatch("status", { message: "Select a session first to edit its class." });
        return;
      }
      await apiRequest(apiBase, `/facilities/classes/${classForm.classId}`, {
        method: "PUT",
        body: JSON.stringify({
          code: classForm.code,
          title: classForm.title,
          description: classForm.description,
          buildingCode: classForm.buildingCode,
          registrationOpenAt: localDateTimeToIso(classForm.registrationOpenAt),
          registrationCloseAt: localDateTimeToIso(classForm.registrationCloseAt)
        })
      });
      await loadFacilities();
      dispatch("status", { message: "Class updated." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function createClass() {
    try {
      await apiRequest(apiBase, "/facilities/classes", {
        method: "POST",
        body: JSON.stringify({
          code: newClassForm.code,
          title: newClassForm.title,
          description: newClassForm.description || "",
          buildingCode: newClassForm.buildingCode,
          registrationOpenAt: localDateTimeToIso(newClassForm.registrationOpenAt),
          registrationCloseAt: localDateTimeToIso(newClassForm.registrationCloseAt)
        })
      });
      newClassForm = {
        code: "",
        title: "",
        description: "",
        buildingCode: "",
        registrationOpenAt: "",
        registrationCloseAt: ""
      };
      await loadFacilities();
      dispatch("status", { message: "Class created." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deleteClass() {
    try {
      if (!classForm.classId) {
        dispatch("status", { message: "Select a session first to delete its class." });
        return;
      }
      await apiRequest(apiBase, `/facilities/classes/${classForm.classId}`, { method: "DELETE" });
      selectedCatalogSessionId = "";
      classForm.classId = "";
      sessionForm.sessionId = "";
      await loadFacilities();
      dispatch("status", { message: "Class deleted." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveSession() {
    try {
      if (!sessionForm.sessionId) {
        dispatch("status", { message: "Select a session first." });
        return;
      }
      await apiRequest(apiBase, `/facilities/sessions/${sessionForm.sessionId}`, {
        method: "PUT",
        body: JSON.stringify({
          roomId: sessionForm.roomId || null,
          startsAt: localDateTimeToIso(sessionForm.startsAt),
          endsAt: localDateTimeToIso(sessionForm.endsAt),
          seatQuota: Number(sessionForm.seatQuota)
        })
      });
      await loadFacilities();
      dispatch("status", { message: "Session updated." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function createSession() {
    try {
      await apiRequest(apiBase, "/facilities/sessions", {
        method: "POST",
        body: JSON.stringify({
          classId: newSessionForm.classId,
          roomId: newSessionForm.roomId || null,
          startsAt: localDateTimeToIso(newSessionForm.startsAt),
          endsAt: localDateTimeToIso(newSessionForm.endsAt),
          seatQuota: Number(newSessionForm.seatQuota)
        })
      });
      newSessionForm = {
        classId: "",
        roomId: "",
        startsAt: "",
        endsAt: "",
        seatQuota: ""
      };
      await loadFacilities();
      dispatch("status", { message: "Session created." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deleteSession() {
    try {
      if (!sessionForm.sessionId) {
        dispatch("status", { message: "Select a session first." });
        return;
      }
      await apiRequest(apiBase, `/facilities/sessions/${sessionForm.sessionId}`, { method: "DELETE" });
      selectedCatalogSessionId = "";
      sessionForm.sessionId = "";
      await loadFacilities();
      dispatch("status", { message: "Session deleted." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function describeChange(payload) {
    const action = payload?.action || "update";
    if (action === "create" && payload.room) {
      return `Created room ${payload.room.building_code}-${payload.room.floor_code}-${payload.room.room_code}`;
    }
    if (action === "import_upsert") {
      return `Imported row ${payload.rowNumber} from job ${payload.sourceJobId}`;
    }
    if (action === "update") {
      const after = payload.after || {};
      return `Updated capacity=${after.capacity ?? "-"}, equipment=${after.equipment ?? "-"}`;
    }
    return action;
  }
</script>

<section class="panel">
  <div class="section-head">
    <h2>Facilities</h2>
    <p class="muted">Manage room inventory and import/export operations.</p>
  </div>

  <div class="grid two">
    <article class="subpanel">
      <h3>Room Master Data</h3>

      <div class="form-stack">
        <div>
          <label for="fac-building">Building / Floor / Room</label>
          <div class="row">
            <input id="fac-building" bind:value={roomForm.buildingCode} placeholder="BLD-A" />
            <input bind:value={roomForm.floorCode} placeholder="F1" />
            <input bind:value={roomForm.roomCode} placeholder="A101" />
          </div>
        </div>

        <div>
          <label for="fac-capacity">Capacity</label>
          <input id="fac-capacity" bind:value={roomForm.capacity} type="number" min="1" />
        </div>

        <div>
          <label for="fac-equipment">Equipment</label>
          <input id="fac-equipment" bind:value={roomForm.equipment} />
        </div>

        <div>
          <label for="fac-access">Accessibility Notes</label>
          <input id="fac-access" bind:value={roomForm.accessibilityNotes} />
        </div>

        <div>
          <label for="fac-tags">Availability Tags (pipe-delimited)</label>
          <input id="fac-tags" bind:value={roomForm.availabilityTags} />
        </div>
      </div>

      <div class="form-actions">
        <button on:click={saveRoom}>Save Room</button>
        <button class="ghost" on:click={exportCsv}>Export CSV</button>
      </div>

      <div class="list compact">
        {#each rooms as room}
          <div class="item">
            <strong>{room.building_code}-{room.floor_code}-{room.room_code}</strong>
            <small>Cap {room.capacity} · {room.equipment || "No equipment notes"}</small>
            <div class="form-actions">
              <button class="ghost" on:click={() => loadRoomHistory(room.id)}>View History</button>
              <button class="ghost" on:click={() => deleteRoom(room.id)}>Delete</button>
            </div>
          </div>
        {/each}
      </div>
    </article>

    <article class="subpanel">
      <h3>CSV Import</h3>
      <p class="muted csv-hint">
        Headers: <span>building_code, floor_code, room_code, capacity, equipment, accessibility_notes, availability_tags</span>
      </p>

      <div class="form-stack">
        <div>
          <label for="fac-csv">CSV text</label>
          <textarea id="fac-csv" bind:value={csvText} rows="12"></textarea>
        </div>
        <div>
          <label for="fac-mode">Import mode</label>
          <select id="fac-mode" bind:value={importMode}>
            <option value="partial_accept">partial_accept</option>
            <option value="all_or_nothing">all_or_nothing</option>
          </select>
        </div>
      </div>

      <div class="form-actions">
        <button on:click={importCsv}>Run Import</button>
      </div>

      {#if lastImportJobId}
        <small>Job ID: {lastImportJobId}</small>
      {/if}

      <div class="list compact">
        {#each importErrors as error}
          <div class="item">
            <strong>Row {error.row_number} · {error.field_name}</strong>
            <small>{error.error_type}: {error.message}</small>
          </div>
        {/each}
      </div>
    </article>
  </div>

  <article class="subpanel history-panel">
    <h3>Room Change History</h3>
    <p class="muted">{selectedRoomId ? `Showing history for room ${selectedRoomId}` : "Select a room to view history."}</p>

    <div class="list compact history-list">
      {#each roomHistory as entry}
        <div class="item">
          <strong>{new Date(entry.changed_at).toLocaleString()}</strong>
          <small>{entry.changed_by_name || "System"}</small>
          <small>{describeChange(entry.change_payload)}</small>
        </div>
      {/each}
    </div>
  </article>

  <div class="grid two history-panel">
    <article class="subpanel">
      <h3>Classes and Sessions</h3>
      <p class="muted">Select a session, then update or remove class/session records.</p>
      <div class="list compact history-list">
        {#each catalogSessions as session}
          <button class="item selectable" on:click={() => selectCatalogSession(session)}>
            <strong>{classCodeOf(session)} · {session.class_title || "Untitled class"}</strong>
            <small>Code {classCodeOf(session)} · {new Date(session.starts_at).toLocaleString()} · quota {session.seat_quota}</small>
          </button>
        {/each}
      </div>
    </article>

    <article class="subpanel">
      <h3>Create Class & Session</h3>
      <label for="fac-new-class-code">New Class Code</label>
      <input id="fac-new-class-code" bind:value={newClassForm.code} />
      <label for="fac-new-class-title">New Class Title</label>
      <input id="fac-new-class-title" bind:value={newClassForm.title} />
      <label for="fac-new-class-desc">New Class Description</label>
      <input id="fac-new-class-desc" bind:value={newClassForm.description} />
      <label for="fac-new-class-building">New Class Building</label>
      <input id="fac-new-class-building" bind:value={newClassForm.buildingCode} />
      <label for="fac-new-class-open">New Class Registration Open</label>
      <input id="fac-new-class-open" type="datetime-local" bind:value={newClassForm.registrationOpenAt} />
      <label for="fac-new-class-close">New Class Registration Close</label>
      <input id="fac-new-class-close" type="datetime-local" bind:value={newClassForm.registrationCloseAt} />
      <div class="form-actions">
        <button on:click={createClass}>Create Class</button>
      </div>

      <label for="fac-new-session-class">New Session Class ID</label>
      <input id="fac-new-session-class" bind:value={newSessionForm.classId} placeholder="class uuid" />
      <label for="fac-new-session-room">New Session Room ID</label>
      <input id="fac-new-session-room" bind:value={newSessionForm.roomId} placeholder="optional room uuid" />
      <label for="fac-new-session-start">New Session Starts</label>
      <input id="fac-new-session-start" type="datetime-local" bind:value={newSessionForm.startsAt} />
      <label for="fac-new-session-end">New Session Ends</label>
      <input id="fac-new-session-end" type="datetime-local" bind:value={newSessionForm.endsAt} />
      <label for="fac-new-session-quota">New Session Seat Quota</label>
      <input id="fac-new-session-quota" type="number" min="1" bind:value={newSessionForm.seatQuota} />
      <div class="form-actions">
        <button on:click={createSession}>Create Session</button>
      </div>

      <h3>Selected Class</h3>
      <label for="fac-class-code">Code</label>
      <input id="fac-class-code" bind:value={classForm.code} />
      <label for="fac-class-title">Title</label>
      <input id="fac-class-title" bind:value={classForm.title} />
      <label for="fac-class-desc">Description</label>
      <input id="fac-class-desc" bind:value={classForm.description} />
      <label for="fac-class-building">Building</label>
      <input id="fac-class-building" bind:value={classForm.buildingCode} />
      <label for="fac-class-open">Registration Open</label>
      <input id="fac-class-open" type="datetime-local" bind:value={classForm.registrationOpenAt} />
      <label for="fac-class-close">Registration Close</label>
      <input id="fac-class-close" type="datetime-local" bind:value={classForm.registrationCloseAt} />
      <div class="form-actions">
        <button class="ghost" on:click={saveClass}>Save Class</button>
        <button class="ghost" on:click={deleteClass}>Delete Class</button>
      </div>

      <h3>Selected Session</h3>
      <label for="fac-session-room">Room ID</label>
      <input id="fac-session-room" bind:value={sessionForm.roomId} placeholder="optional room uuid" />
      <label for="fac-session-start">Starts</label>
      <input id="fac-session-start" type="datetime-local" bind:value={sessionForm.startsAt} />
      <label for="fac-session-end">Ends</label>
      <input id="fac-session-end" type="datetime-local" bind:value={sessionForm.endsAt} />
      <label for="fac-session-quota">Seat Quota</label>
      <input id="fac-session-quota" type="number" min="1" bind:value={sessionForm.seatQuota} />
      <div class="form-actions">
        <button class="ghost" on:click={saveSession}>Save Session</button>
        <button class="ghost" on:click={deleteSession}>Delete Session</button>
      </div>
    </article>
  </div>
</section>

<style>
  .section-head {
    margin-bottom: var(--space-4);
  }

  .section-head h2 {
    margin-bottom: var(--space-1);
  }

  .subpanel {
    border: 1px solid #d6e8e7;
    border-radius: 12px;
    padding: var(--space-4);
    background: #fcfffe;
  }

  .subpanel h3 {
    margin-top: 0;
    margin-bottom: var(--space-2);
  }

  .history-panel {
    margin-top: var(--space-4);
  }

  .history-list {
    max-height: 280px;
  }

  .csv-hint {
    margin-top: 0;
    overflow-wrap: anywhere;
  }

  .csv-hint span {
    display: inline-block;
    max-width: 100%;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.8rem;
    line-height: 1.35;
  }
</style>
