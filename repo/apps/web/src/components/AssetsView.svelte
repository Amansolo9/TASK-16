<script>
  import { createEventDispatcher } from "svelte";
  import { apiRequest } from "../lib/http.js";

  export let apiBase;
  export let currentUser;

  const dispatch = createEventDispatcher();

  let initializedFor = null;
  let assets = [];
  let selectedAsset = null;
  let selectedAssetJobs = [];
  let metadataForm = {
    originalName: "",
    copyrightNotice: "",
    licenseText: ""
  };

  let fileInput;
  let uploadForm = {
    copyrightNotice: "",
    licenseText: ""
  };
  let uploading = false;

  $: if (currentUser?.id && initializedFor !== currentUser.id) {
    initializedFor = currentUser.id;
    loadAssets();
  }

  async function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || "");
        const comma = raw.indexOf(",");
        resolve(comma >= 0 ? raw.slice(comma + 1) : raw);
      };
      reader.onerror = () => reject(new Error("Failed to read selected file"));
      reader.readAsDataURL(file);
    });
  }

  async function loadAssets() {
    try {
      const res = await apiRequest(apiBase, "/assets/my/list", { method: "GET" });
      assets = res.items;
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function uploadAsset() {
    if (!fileInput?.files?.[0]) {
      dispatch("status", { message: "Please select an image/video/audio file first." });
      return;
    }
    if (!uploadForm.copyrightNotice.trim() || !uploadForm.licenseText.trim()) {
      dispatch("status", { message: "Copyright and license are required before publishing." });
      return;
    }

    uploading = true;
    try {
      const file = fileInput.files[0];
      const contentBase64 = await fileToBase64(file);
      await apiRequest(apiBase, "/assets/upload-metadata", {
        method: "POST",
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          contentBase64,
          copyrightNotice: uploadForm.copyrightNotice.trim(),
          licenseText: uploadForm.licenseText.trim()
        })
      });
      uploadForm = { copyrightNotice: "", licenseText: "" };
      fileInput.value = "";
      dispatch("status", { message: "Asset uploaded and queued for local processing." });
      await loadAssets();
    } catch (error) {
      dispatch("status", { message: error.message });
    } finally {
      uploading = false;
    }
  }

  async function inspectAsset(assetId) {
    try {
      const [meta, jobs] = await Promise.all([
        apiRequest(apiBase, `/assets/${assetId}`, { method: "GET" }),
        apiRequest(apiBase, `/assets/${assetId}/jobs`, { method: "GET" })
      ]);
      selectedAsset = meta;
      selectedAssetJobs = jobs.items;
      metadataForm = {
        originalName: meta.asset.original_name || "",
        copyrightNotice: meta.asset.copyright_notice || "",
        licenseText: meta.asset.license_text || ""
      };
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function publishAsset(assetId) {
    try {
      await apiRequest(apiBase, `/assets/${assetId}/publish`, { method: "POST", body: "{}" });
      dispatch("status", { message: "Asset published and available on local static URLs." });
      await loadAssets();
      if (selectedAsset?.asset?.id === assetId) {
        await inspectAsset(assetId);
      }
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function saveMetadata(assetId) {
    try {
      await apiRequest(apiBase, `/assets/${assetId}/metadata`, {
        method: "PUT",
        body: JSON.stringify(metadataForm)
      });
      dispatch("status", { message: "Metadata updated." });
      await inspectAsset(assetId);
      await loadAssets();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function unpublishAsset(assetId) {
    try {
      await apiRequest(apiBase, `/assets/${assetId}/unpublish`, { method: "POST", body: "{}" });
      dispatch("status", { message: "Asset moved back to draft." });
      await inspectAsset(assetId);
      await loadAssets();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }

  async function deleteAsset(assetId) {
    try {
      await apiRequest(apiBase, `/assets/${assetId}`, { method: "DELETE" });
      dispatch("status", { message: "Asset deleted." });
      selectedAsset = null;
      selectedAssetJobs = [];
      await loadAssets();
    } catch (error) {
      dispatch("status", { message: error.message });
    }
  }
</script>

<section class="panel">
  <h2>Digital Assets</h2>
  <p class="muted">Upload local media, process derivatives, and publish to local static URLs (no external CDN).</p>

  <div class="grid two">
    <article>
      <h3>Upload Media</h3>
      <label for="asset-file">Asset file</label>
      <input id="asset-file" bind:this={fileInput} type="file" accept="image/*,video/*,audio/*" />

      <label for="asset-copyright">Copyright / ownership</label>
      <input id="asset-copyright" bind:value={uploadForm.copyrightNotice} placeholder="Owner / source statement" />

      <label for="asset-license">License / permission</label>
      <input id="asset-license" bind:value={uploadForm.licenseText} placeholder="Usage permission details" />

      <div class="form-actions">
        <button disabled={uploading} on:click={uploadAsset}>{uploading ? "Uploading..." : "Upload"}</button>
      </div>

      <h3>My Assets</h3>
      <div class="list compact">
        {#each assets as asset}
          <div class="item">
            <strong>{asset.original_name}</strong>
            <small>{asset.mime_type} · {asset.processing_status} · {asset.publish_status}</small>
            <div class="form-actions">
              <button class="ghost" on:click={() => inspectAsset(asset.id)}>Inspect</button>
              {#if asset.publish_status !== "published"}
                <button on:click={() => publishAsset(asset.id)}>Publish</button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </article>

    <article>
      <h3>Asset Metadata</h3>
      {#if selectedAsset}
        <div class="item">
          <strong>{selectedAsset.asset.original_name}</strong>
          <small>Status: {selectedAsset.asset.processing_status} · Publish: {selectedAsset.asset.publish_status}</small>
          <small>Original URL:</small>
          <a href={selectedAsset.asset.originalUrl} target="_blank" rel="noreferrer">{selectedAsset.asset.originalUrl}</a>
        </div>

        <label for="asset-edit-name">File name</label>
        <input id="asset-edit-name" bind:value={metadataForm.originalName} />
        <label for="asset-edit-copyright">Copyright notice</label>
        <input id="asset-edit-copyright" bind:value={metadataForm.copyrightNotice} />
        <label for="asset-edit-license">License text</label>
        <input id="asset-edit-license" bind:value={metadataForm.licenseText} />
        <div class="form-actions">
          <button class="ghost" on:click={() => saveMetadata(selectedAsset.asset.id)}>Save Metadata</button>
          {#if selectedAsset.asset.publish_status === "published"}
            <button class="ghost" on:click={() => unpublishAsset(selectedAsset.asset.id)}>Unpublish</button>
          {/if}
          <button class="ghost" on:click={() => deleteAsset(selectedAsset.asset.id)}>Delete Asset</button>
        </div>

        <h3>Derivatives</h3>
        <div class="list compact">
          {#each selectedAsset.derivatives as derivative}
            <div class="item">
              <strong>{derivative.variant}</strong>
              <small>{derivative.width || "-"}x{derivative.height || "-"}</small>
              <a href={derivative.publicUrl} target="_blank" rel="noreferrer">{derivative.publicUrl}</a>
            </div>
          {/each}
        </div>

        <h3>Processing Jobs</h3>
        <div class="list compact">
          {#each selectedAssetJobs as job}
            <div class="item">
              <strong>{job.queue_name}</strong>
              <small>{job.status} · attempts {job.attempts}</small>
              {#if job.last_error}
                <small>{job.last_error}</small>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">Select an asset from the left to inspect metadata, derivatives, and processing jobs.</p>
      {/if}
    </article>
  </div>
</section>
