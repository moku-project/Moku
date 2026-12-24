<script lang="ts">
  import { onDestroy } from "svelte";
  import { X, ArrowLeft, Warning } from "phosphor-svelte";
  import Modal from "#lib/components/shared/ui/Modal.svelte";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { TrackerImportSession } from "./trackerImport/session.svelte.ts";
  import PickPhase from "./trackerImport/PickPhase.svelte";
  import MatchingPhase from "./trackerImport/MatchingPhase.svelte";
  import AssignPhase from "./trackerImport/AssignPhase.svelte";
  import DonePhase from "./trackerImport/DonePhase.svelte";

  interface Props {
    trackerKey: string;
    trackerName: string;
    username?: string | null;
    onClose: () => void;
    onDone: () => void;
  }
  let { trackerKey, trackerName, username = null, onClose, onDone }: Props = $props();

  const session = new TrackerImportSession(() => trackerKey);
  const phase = $derived(session.phase);

  extensionsState.load().then(() => {
    session.applyKindChrome();
    void session.refreshSnapshot();
  });

  onDestroy(() => session.destroy());

  // Escape stops a running match or import before it closes the dialog.
  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || (phase !== "matching" && phase !== "importing")) return;
    e.stopPropagation();
    session.stopWork();
  }

  function close() {
    session.close();
    onClose();
  }
</script>

<Modal onClose={close} dismissible={phase !== "importing"}>
  <div class="modal" role="dialog" aria-modal="true" aria-label={t('trackerImport.title', { tracker: trackerName })} tabindex="-1" onkeydown={onKey} class:modal-wide={phase === "assign"} class:modal-fill={phase === "matching" || phase === "assign" || phase === "importing"}>

    <div class="modal-header">
      <div class="header-left">
        {#if phase === "matching" || phase === "assign" || phase === "done"}
          <button class="header-nav-btn" onclick={() => session.goBack()} title={t('trackerImport.backToOptions')}>
            <ArrowLeft size={14} weight="light" />
          </button>
        {/if}
        <div class="source-context">
          <div class="source-icon-wrap logo">
            <TrackerLogo trackerKey={trackerKey} size={22} />
          </div>
          <div class="source-context-info">
            <span class="modal-eyebrow">{t('trackerImport.eyebrow')}</span>
            <span class="modal-title">{t('trackerImport.title', { tracker: trackerName })}</span>
            <span class="modal-sub">
              <Warning size={12} weight="bold" />
              {t('trackerImport.rateLimitNote', { tracker: trackerName })}
            </span>
          </div>
        </div>
      </div>
      {#if phase !== "importing"}
        <button class="header-nav-btn" onclick={close} title={t('common.close')}><X size={14} weight="light" /></button>
      {/if}
    </div>

    <div class="body">
      {#if phase === "pick-target"}
        <PickPhase {session} />
      {:else if phase === "matching" || phase === "importing"}
        <MatchingPhase {session} {trackerName} />
      {:else if phase === "assign"}
        <AssignPhase {session} />
      {:else if phase === "done"}
        <DonePhase {session} {username} onDone={() => { session.clearCache(); onDone(); }} />
      {/if}
    </div>
  </div>
</Modal>

<style>
  .modal { background: var(--bg-base); border: 1px solid var(--border-base); border-radius: var(--radius-xl); width: 560px; max-width: calc(100% - var(--sp-6)); max-height: calc(100% - var(--sp-8)); min-height: 0; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 8px 40px rgba(0,0,0,0.5); }
  .modal-wide { width: min(860px, 100%); }
  .modal-fill { align-self: stretch; }

  .modal-header { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-4) var(--sp-5); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .header-left { display: flex; align-items: flex-start; gap: var(--sp-3); min-width: 0; }
  .source-context { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; }
  .source-context-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .modal-eyebrow { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .modal-title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); }
  .modal-sub {
    display: flex; align-items: flex-start; gap: 6px;
    font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted);
    letter-spacing: var(--tracking-wide); line-height: 1.4;
  }
  .modal-sub :global(svg) { flex-shrink: 0; margin-top: 1px; color: var(--text-faint); }
  .header-nav-btn { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: var(--radius-md); color: var(--text-faint); background: none; border: 1px solid transparent; cursor: pointer; transition: color 0.12s ease, background 0.12s ease, border-color 0.12s ease, transform 0.08s ease; flex-shrink: 0; margin-top: 2px; }
  .header-nav-btn:hover { color: var(--text-muted); background: var(--bg-raised); border-color: var(--border-dim); }
  .header-nav-btn:active { transform: scale(0.9); background: var(--bg-overlay); }

  .body { flex: 1; overflow: hidden; display: flex; flex-direction: column; min-height: 0; }

  /* Shared by the phase components; :where keeps these weaker than each phase's own rules. */
  :where(.modal) :global(.source-icon-wrap) { width: 36px; height: 36px; border-radius: var(--radius-md); overflow: hidden; flex-shrink: 0; background: var(--bg-raised); border: 1px solid var(--border-dim); }
  :where(.modal) :global(.source-icon-wrap.logo) { display: flex; align-items: center; justify-content: center; }
  :where(.modal) :global(.source-icon-wrap.small) { width: 20px; height: 20px; border-radius: var(--radius-sm); }
  :where(.modal) :global(:where(.source-icon-wrap) .source-icon) { width: 100%; height: 100%; object-fit: cover; }

  :where(.modal) :global(.entry-cover-wrap) { width: 28px; height: 42px; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-raised); border: 1px solid var(--border-dim); flex-shrink: 0; }
  :where(.modal) :global(:where(.entry-cover-wrap) .entry-cover) { width: 100%; height: 100%; object-fit: cover; }
  :where(.modal) :global(.entry-info) { flex: 1; display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden; }
  :where(.modal) :global(.entry-title) { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: var(--text-sm); color: var(--text-secondary); }
  :where(.modal) :global(.entry-title-text) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  :where(.modal) :global(.new-pill) { flex-shrink: 0; font-family: var(--font-ui); font-size: 9px; letter-spacing: var(--tracking-wide); text-transform: uppercase; padding: 0 5px; border-radius: var(--radius-sm); color: var(--accent-fg); border: 1px solid var(--accent-dim); background: var(--accent-muted); }
  :where(.modal) :global(.entry-sub) { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  :where(.modal) :global(.entry-no-match), :where(.modal) :global(.entry-searching), :where(.modal) :global(.entry-already-label) { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  :where(.modal) :global(.entry-done) { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--color-success); letter-spacing: var(--tracking-wide); }
  :where(.modal) :global(.entry-fail) { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--color-error); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  :where(.modal) :global(.review-actions) { display: flex; justify-content: flex-end; align-items: center; gap: var(--sp-2); padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--border-dim); flex-shrink: 0; }
  :where(.modal) :global(.back-btn) { display: flex; align-items: center; gap: 6px; font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 6px 10px; border-radius: var(--radius-md); background: none; color: var(--text-muted); border: 1px solid var(--border-dim); cursor: pointer; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  :where(.modal) :global(.back-btn:hover:not(:disabled)) { color: var(--text-secondary); border-color: var(--border-strong); background: var(--bg-raised); }
  :where(.modal) :global(.migrate-btn) { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 7px 16px; border-radius: var(--radius-md); background: var(--accent-dim); border: 1px solid var(--accent); color: var(--accent-fg); cursor: pointer; transition: background var(--t-base), border-color var(--t-base); }
  :where(.modal) :global(.migrate-btn:hover:not(:disabled)) { background: var(--accent-muted); border-color: var(--accent-bright); }
  :where(.modal) :global(.migrate-btn:disabled) { opacity: 0.4; cursor: default; }
</style>
