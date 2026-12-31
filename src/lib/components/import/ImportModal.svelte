<script lang="ts">
  import { ArrowLeft } from "phosphor-svelte";
  import { importFlow } from "#lib/state/imports.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import Modal from "#lib/components/shared/ui/Modal.svelte";
  import CloseButton from "#lib/components/shared/ui/CloseButton.svelte";
  import ImportStart from "./ImportStart.svelte";
  import ImportReview from "./ImportReview.svelte";
  import ImportProgress from "./ImportProgress.svelte";

  const job = $derived(importFlow.job);
</script>

<Modal onClose={() => importFlow.close()}>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={job?.label ?? t("import.title")} tabindex="-1">
    <header class="head">
      {#if job}
        <button class="back" aria-label={t("import.allImports")} title={t("import.allImports")} onclick={() => importFlow.back()}>
          <ArrowLeft size={14} weight="light" />
        </button>
      {/if}
      <span class="title">{job?.label ?? t("import.title")}</span>
      <CloseButton onclick={() => importFlow.close()} />
    </header>
    <div class="body">
      {#if !job}
        <ImportStart tracker={importFlow.tracker} onOpen={(id) => importFlow.load(id)} />
      {:else if job.state === "REVIEW"}
        <ImportReview {job} onChange={(j) => importFlow.set(j)} onDiscard={() => importFlow.back()} />
      {:else}
        <ImportProgress {job} />
      {/if}
    </div>
  </div>
</Modal>

<style>
  .dialog { display: flex; flex-direction: column; width: 680px; max-width: calc(100% - var(--sp-6)); max-height: min(780px, calc(100% - var(--sp-8))); background: var(--bg-base); border: 1px solid var(--edge-base); border-radius: var(--radius-xl); box-shadow: 0 8px 40px rgba(0, 0, 0, 0.5); overflow: hidden; }
  .head { display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-5); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .back { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-left: calc(-1 * var(--sp-2)); border-radius: var(--radius-sm); border: none; background: none; color: var(--text-muted); cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .back:hover { color: var(--text-primary); background: var(--bg-overlay); }
  .title { flex: 1; min-width: 0; font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
</style>
