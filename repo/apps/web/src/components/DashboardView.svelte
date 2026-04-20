<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let searchText = "";
  let searchResults = [];
  let suggestions = [];
  let trending = [];

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadSuggestions();
    loadTrending();
  }

  async function loadSuggestions() {
    try {
      const res = await apiRequest(apiBase, "/search/suggestions", { method: "GET" });
      suggestions = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function runSearch() {
    try {
      const res = await apiRequest(apiBase, `/search/query?q=${encodeURIComponent(searchText)}`, { method: "GET" });
      searchResults = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function loadTrending() {
    try {
      const res = await apiRequest(apiBase, "/search/trending", { method: "GET" });
      trending = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Search & Analytics</h2>
  <div class="row">
    <input bind:value={searchText} placeholder="Search classes, rooms, posts" />
    <button on:click={runSearch}>Search</button>
  </div>
  <p class="muted">Recent suggestions: {suggestions.map((x) => x.query_text).join(", ") || "none"}</p>
  <p class="muted">Trending today: {trending.map((x) => x.keyword).join(", ") || "none"}</p>
  <div class="list">
    {#each searchResults as item}
      <article class="item">
        <strong>{item.source_type}</strong>
        <p>{item.title}</p>
        <small>{item.snippet}</small>
      </article>
    {/each}
  </div>
</section>
