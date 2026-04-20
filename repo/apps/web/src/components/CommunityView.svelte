<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let postBody = "";
  let commentBodyByPost = {};
  let communityFeed = [];
  let commentsByPost = {};
  let menuOpenPostId = "";
  let editingPostId = "";
  let editingPostBody = "";
  let editingCommentId = "";
  let editingCommentBody = "";

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadCommunity();
  }

  async function loadCommunity() {
    try {
      const res = await apiRequest(apiBase, "/community/feed", { method: "GET" });
      communityFeed = res.items;

      const commentResults = await Promise.allSettled(
        communityFeed.map((post) => apiRequest(apiBase, `/community/posts/${post.id}/comments`, { method: "GET" }))
      );

      const mapped = {};
      for (let i = 0; i < communityFeed.length; i += 1) {
        const postId = communityFeed[i].id;
        mapped[postId] = commentResults[i].status === "fulfilled" ? commentResults[i].value.items : [];
      }
      commentsByPost = mapped;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function createPost() {
    try {
      await apiRequest(apiBase, "/community/posts", {
        method: "POST",
        body: JSON.stringify({ body: postBody })
      });
      postBody = "";
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function comment(postId) {
    try {
      await apiRequest(apiBase, "/community/comments", {
        method: "POST",
        body: JSON.stringify({ postId, body: commentBodyByPost[postId] || "" })
      });
      commentBodyByPost = { ...commentBodyByPost, [postId]: "" };
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function like(postId) {
    try {
      await apiRequest(apiBase, "/community/likes", { method: "POST", body: JSON.stringify({ postId }) });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function unlike(postId) {
    try {
      await apiRequest(apiBase, `/community/likes/${postId}`, { method: "DELETE" });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function favorite(postId) {
    try {
      await apiRequest(apiBase, "/community/favorites", { method: "POST", body: JSON.stringify({ postId }) });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function unfavorite(postId) {
    try {
      await apiRequest(apiBase, `/community/favorites/${postId}`, { method: "DELETE" });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function report(postId) {
    try {
      await apiRequest(apiBase, "/community/reports", {
        method: "POST",
        body: JSON.stringify({ targetType: "post", targetId: postId, reason: "User report" })
      });
      dispatch("status", { message: "Report submitted." });
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function blockAuthor(post) {
    try {
      await apiRequest(apiBase, "/community/block", {
        method: "POST",
        body: JSON.stringify({ blockedUserId: post.author_id })
      });
      dispatch("status", { message: `Blocked ${post.author_name}.` });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function unblockAuthor(post) {
    try {
      await apiRequest(apiBase, `/community/block/${post.author_id}`, { method: "DELETE" });
      dispatch("status", { message: `Unblocked ${post.author_name}.` });
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function canManageAuthor(authorId) {
    return currentUser?.id === authorId || currentUser?.roles?.includes("moderator") || currentUser?.roles?.includes("reviewer");
  }

  function startPostEdit(post) {
    editingPostId = post.id;
    editingPostBody = post.body;
  }

  async function savePostEdit(postId) {
    try {
      await apiRequest(apiBase, `/community/posts/${postId}`, {
        method: "PUT",
        body: JSON.stringify({ body: editingPostBody })
      });
      editingPostId = "";
      editingPostBody = "";
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deletePost(postId) {
    try {
      await apiRequest(apiBase, `/community/posts/${postId}`, { method: "DELETE" });
      editingPostId = "";
      editingPostBody = "";
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function startCommentEdit(commentItem) {
    editingCommentId = commentItem.id;
    editingCommentBody = commentItem.body;
  }

  async function saveCommentEdit(commentId) {
    try {
      await apiRequest(apiBase, `/community/comments/${commentId}`, {
        method: "PUT",
        body: JSON.stringify({ body: editingCommentBody })
      });
      editingCommentId = "";
      editingCommentBody = "";
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deleteComment(commentId) {
    try {
      await apiRequest(apiBase, `/community/comments/${commentId}`, { method: "DELETE" });
      editingCommentId = "";
      editingCommentBody = "";
      await loadCommunity();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  function toggleMenu(postId) {
    menuOpenPostId = menuOpenPostId === postId ? "" : postId;
  }
</script>

<section class="panel">
  <h2>Community Hub</h2>
  <label for="community-post">New post</label>
  <textarea id="community-post" bind:value={postBody} rows="4"></textarea>
  <div class="form-actions composer-actions">
    <button on:click={createPost}>Publish</button>
  </div>

  <div class="list">
    {#each communityFeed as post}
      <article class="item post-card">
        <header class="post-head">
          <strong class="post-author">{post.author_name}</strong>
          <button class="menu-trigger" aria-label="Open moderation menu" on:click={() => toggleMenu(post.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg>
          </button>
        </header>

        {#if post.body.toLowerCase().includes("robotics")}
          <h3 class="post-headline">Robotics</h3>
        {/if}

        {#if editingPostId === post.id}
          <div class="comment-pill">
            <input bind:value={editingPostBody} />
            <button class="send-icon" aria-label="Save post edit" on:click={() => savePostEdit(post.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l16-8L4 4l2.2 6.5L14 12l-7.8 1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            </button>
          </div>
        {:else}
          <p class="post-body">{post.body}</p>
        {/if}

        <div class="post-toolbar">
          <div class="engagement">
            <button class="icon-button" aria-label="Like" on:click={() => (post.liked_by_me ? unlike(post.id) : like(post.id))}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.1 20.3l-1.1-1C5.1 14 2 11.2 2 7.8 2 5.1 4.1 3 6.8 3c1.7 0 3.3.8 4.2 2.2C11.9 3.8 13.5 3 15.2 3 17.9 3 20 5.1 20 7.8c0 3.4-3.1 6.2-8.9 11.5l-1 .9z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            </button>
            <small>{post.like_count}</small>

            <button class="icon-button" aria-label="Favorite" on:click={() => (post.favorited_by_me ? unfavorite(post.id) : favorite(post.id))}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.3l-5.3 3.2 1.4-6-4.7-4.1 6.2-.5L12 4l2.4 5.9 6.2.5-4.7 4.1 1.4 6z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
            </button>
            <small>{post.favorite_count}</small>
          </div>

          {#if menuOpenPostId === post.id}
            <div class="mod-menu">
              <button class="ghost" on:click={() => report(post.id)}>Report</button>
              <button class="ghost" on:click={() => (post.blocked_by_me ? unblockAuthor(post) : blockAuthor(post))}>
                {post.blocked_by_me ? "Unblock" : "Block"}
              </button>
              {#if canManageAuthor(post.author_id)}
                <button class="ghost" on:click={() => startPostEdit(post)}>Edit</button>
                <button class="ghost" on:click={() => deletePost(post.id)}>Delete</button>
              {/if}
            </div>
          {/if}
        </div>

        <div class="comment-pill">
          <input bind:value={commentBodyByPost[post.id]} placeholder="Write a comment" />
          <button class="send-icon" aria-label="Send comment" on:click={() => comment(post.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l16-8L4 4l2.2 6.5L14 12l-7.8 1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
          </button>
        </div>

        {#if (commentsByPost[post.id] || []).length > 0}
          <div class="comment-list">
            {#each commentsByPost[post.id] as commentItem}
              <div class="comment-row">
                <strong>{commentItem.author_name}</strong>
                {#if editingCommentId === commentItem.id}
                  <div class="comment-pill">
                    <input bind:value={editingCommentBody} />
                    <button class="send-icon" aria-label="Save comment edit" on:click={() => saveCommentEdit(commentItem.id)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l16-8L4 4l2.2 6.5L14 12l-7.8 1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
                    </button>
                  </div>
                {:else}
                  <small>{commentItem.body}</small>
                {/if}
                {#if canManageAuthor(commentItem.author_id)}
                  <div class="form-actions">
                    <button class="ghost" on:click={() => startCommentEdit(commentItem)}>Edit</button>
                    <button class="ghost" on:click={() => deleteComment(commentItem.id)}>Delete</button>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </article>
    {/each}
  </div>
</section>

<style>
  .composer-actions {
    margin-top: 0.6rem;
  }

  .post-card {
    padding: 1rem 1.05rem;
    border-color: #dce8e7;
    background: linear-gradient(180deg, #ffffff 0%, #fcfffe 100%);
  }

  .post-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.35rem;
  }

  .post-author {
    font-size: 0.86rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: #456764;
    text-transform: uppercase;
  }

  .menu-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    color: #6a8f8b;
    border: 1px solid #d5e5e3;
    min-height: 1.9rem;
    min-width: 1.9rem;
    padding: 0;
    border-radius: 999px;
    line-height: 0;
  }

  .menu-trigger svg {
    width: 0.95rem;
    height: 0.95rem;
    fill: currentColor;
  }

  .post-headline {
    margin: 0.25rem 0 0.15rem;
    font-family: "Georgia", "Times New Roman", serif;
    font-size: 1.35rem;
    font-weight: 600;
    color: #174643;
    letter-spacing: 0.02em;
  }

  .post-body {
    margin: 0.1rem 0 0.75rem;
    line-height: 1.55;
    color: #163634;
  }

  .post-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2rem;
  }

  .engagement {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: #2c7f77;
  }

  .icon-button {
    background: transparent;
    color: #2c7f77;
    border: none;
    min-height: 1.8rem;
    min-width: 1.8rem;
    padding: 0;
  }

  .icon-button svg,
  .send-icon svg {
    width: 1rem;
    height: 1rem;
  }

  .mod-menu {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .comment-pill {
    margin-top: 0.7rem;
    position: relative;
  }

  .comment-pill input {
    border-radius: 999px;
    padding-right: 2.3rem;
    min-height: 2.1rem;
  }

  .send-icon {
    position: absolute;
    right: 0.35rem;
    top: 50%;
    transform: translateY(-50%);
    background: transparent;
    color: #2c7f77;
    border: none;
    min-height: 1.5rem;
    min-width: 1.5rem;
    padding: 0;
  }

  .comment-list {
    margin-top: 0.7rem;
    display: grid;
    gap: 0.45rem;
  }

  .comment-row {
    border-top: 1px solid #edf4f3;
    padding-top: 0.45rem;
    display: grid;
    gap: 0.1rem;
  }

  .comment-row strong {
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #648684;
  }
</style>
