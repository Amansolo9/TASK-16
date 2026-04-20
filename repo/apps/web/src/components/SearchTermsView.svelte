<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let synonyms = [];
  let synonymForm = { sourceTerm: "", synonymTerm: "" };
  let editingSynonymId = "";

  let dictionaryTerms = [];
  let dictionaryForm = { term: "" };
  let editingDictionaryId = "";

  let sensitiveTerms = [];
  let sensitiveForm = { term: "", matchMode: "contains", severity: "high", isActive: true };
  let editingSensitiveId = "";

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadData();
  }

  async function loadData() {
    try {
      const [synonymsRes, dictionaryRes, sensitiveRes] = await Promise.all([
        apiRequest(apiBase, "/search/admin/synonyms", { method: "GET" }),
        apiRequest(apiBase, "/search/admin/dictionary-terms", { method: "GET" }),
        apiRequest(apiBase, "/search/admin/sensitive-terms", { method: "GET" })
      ]);
      synonyms = synonymsRes.items;
      dictionaryTerms = dictionaryRes.items;
      sensitiveTerms = sensitiveRes.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveSynonym() {
    try {
      if (editingSynonymId) {
        await apiRequest(apiBase, `/search/admin/synonyms/${editingSynonymId}`, {
          method: "PUT",
          body: JSON.stringify(synonymForm)
        });
      } else {
        await apiRequest(apiBase, "/search/admin/synonyms", {
          method: "POST",
          body: JSON.stringify(synonymForm)
        });
      }
      synonymForm = { sourceTerm: "", synonymTerm: "" };
      editingSynonymId = "";
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function editSynonym(item) {
    editingSynonymId = item.id;
    synonymForm = { sourceTerm: item.source_term, synonymTerm: item.synonym_term };
  }

  async function removeSynonym(id) {
    try {
      await apiRequest(apiBase, `/search/admin/synonyms/${id}`, { method: "DELETE" });
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveDictionaryTerm() {
    try {
      if (editingDictionaryId) {
        await apiRequest(apiBase, `/search/admin/dictionary-terms/${editingDictionaryId}`, {
          method: "PUT",
          body: JSON.stringify(dictionaryForm)
        });
      } else {
        await apiRequest(apiBase, "/search/admin/dictionary-terms", {
          method: "POST",
          body: JSON.stringify(dictionaryForm)
        });
      }
      dictionaryForm = { term: "" };
      editingDictionaryId = "";
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function editDictionaryTerm(item) {
    editingDictionaryId = item.id;
    dictionaryForm = { term: item.term };
  }

  async function removeDictionaryTerm(id) {
    try {
      await apiRequest(apiBase, `/search/admin/dictionary-terms/${id}`, { method: "DELETE" });
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveSensitiveTerm() {
    try {
      if (editingSensitiveId) {
        await apiRequest(apiBase, `/search/admin/sensitive-terms/${editingSensitiveId}`, {
          method: "PUT",
          body: JSON.stringify(sensitiveForm)
        });
      } else {
        await apiRequest(apiBase, "/search/admin/sensitive-terms", {
          method: "POST",
          body: JSON.stringify(sensitiveForm)
        });
      }
      sensitiveForm = { term: "", matchMode: "contains", severity: "high", isActive: true };
      editingSensitiveId = "";
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function editSensitiveTerm(item) {
    editingSensitiveId = item.id;
    sensitiveForm = {
      term: item.term,
      matchMode: item.match_mode,
      severity: item.severity,
      isActive: item.is_active
    };
  }

  async function removeSensitiveTerm(id) {
    try {
      await apiRequest(apiBase, `/search/admin/sensitive-terms/${id}`, { method: "DELETE" });
      await loadData();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Search Terms</h2>
  <p class="muted">Manage synonyms and dictionary terms used by offline search and spelling support.</p>

  <div class="grid two">
    <article class="subpanel">
      <h3>Synonyms</h3>
      <div class="form-stack">
        <div>
          <label for="syn-src">Source term</label>
          <input id="syn-src" bind:value={synonymForm.sourceTerm} placeholder="robotics" />
        </div>
        <div>
          <label for="syn-term">Synonym term</label>
          <input id="syn-term" bind:value={synonymForm.synonymTerm} placeholder="automation" />
        </div>
      </div>

      <div class="form-actions">
        <button on:click={saveSynonym}>{editingSynonymId ? "Update" : "Add"} synonym</button>
        {#if editingSynonymId}
          <button class="ghost" on:click={() => { editingSynonymId = ""; synonymForm = { sourceTerm: "", synonymTerm: "" }; }}>Cancel</button>
        {/if}
      </div>

      <div class="list compact">
        {#each synonyms as item}
          <div class="item">
            <strong>{item.source_term} -> {item.synonym_term}</strong>
            <small>Updated {new Date(item.updated_at).toLocaleString()}</small>
            <div class="form-actions">
              <button class="ghost" on:click={() => editSynonym(item)}>Edit</button>
              <button class="ghost" on:click={() => removeSynonym(item.id)}>Delete</button>
            </div>
          </div>
        {/each}
      </div>
    </article>

    <article class="subpanel">
      <h3>Dictionary Terms</h3>
      <div class="form-stack">
        <div>
          <label for="dict-term">Term</label>
          <input id="dict-term" bind:value={dictionaryForm.term} placeholder="continuum" />
        </div>
      </div>

      <div class="form-actions">
        <button on:click={saveDictionaryTerm}>{editingDictionaryId ? "Update" : "Add"} term</button>
        {#if editingDictionaryId}
          <button class="ghost" on:click={() => { editingDictionaryId = ""; dictionaryForm = { term: "" }; }}>Cancel</button>
        {/if}
      </div>

      <div class="list compact">
        {#each dictionaryTerms as item}
          <div class="item">
            <strong>{item.term}</strong>
            <small>Updated {new Date(item.updated_at).toLocaleString()}</small>
            <div class="form-actions">
              <button class="ghost" on:click={() => editDictionaryTerm(item)}>Edit</button>
              <button class="ghost" on:click={() => removeDictionaryTerm(item.id)}>Delete</button>
            </div>
          </div>
        {/each}
      </div>
    </article>

    <article class="subpanel">
      <h3>Sensitive Terms</h3>
      <div class="form-stack">
        <div>
          <label for="sens-term">Term</label>
          <input id="sens-term" bind:value={sensitiveForm.term} placeholder="banned phrase" />
        </div>
        <div>
          <label for="sens-mode">Match mode</label>
          <select id="sens-mode" bind:value={sensitiveForm.matchMode}>
            <option value="contains">contains</option>
            <option value="exact">exact</option>
          </select>
        </div>
        <div>
          <label for="sens-severity">Severity</label>
          <select id="sens-severity" bind:value={sensitiveForm.severity}>
            <option value="low">low</option>
            <option value="medium">medium</option>
            <option value="high">high</option>
          </select>
        </div>
        <label><input type="checkbox" bind:checked={sensitiveForm.isActive} /> Active</label>
      </div>

      <div class="form-actions">
        <button on:click={saveSensitiveTerm}>{editingSensitiveId ? "Update" : "Add"} sensitive term</button>
        {#if editingSensitiveId}
          <button class="ghost" on:click={() => { editingSensitiveId = ""; sensitiveForm = { term: "", matchMode: "contains", severity: "high", isActive: true }; }}>Cancel</button>
        {/if}
      </div>

      <div class="list compact">
        {#each sensitiveTerms as item}
          <div class="item">
            <strong>{item.term}</strong>
            <small>{item.match_mode} · {item.severity} · {item.is_active ? "active" : "inactive"}</small>
            <div class="form-actions">
              <button class="ghost" on:click={() => editSensitiveTerm(item)}>Edit</button>
              <button class="ghost" on:click={() => removeSensitiveTerm(item.id)}>Delete</button>
            </div>
          </div>
        {/each}
      </div>
    </article>
  </div>
</section>

<style>
  .subpanel {
    border: 1px solid #d6e8e7;
    border-radius: 12px;
    padding: var(--space-4);
    background: #fcfffe;
  }

  h3 {
    margin-top: 0;
  }
</style>
