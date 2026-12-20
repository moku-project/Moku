<script lang="ts">
  import { t } from "#lib/i18n/index.svelte.ts";
  import Modal from "#lib/components/shared/ui/Modal.svelte";

  interface Props {
    onConfirm: () => void;
    onCancel:  () => void;
  }

  const { onConfirm, onCancel }: Props = $props();
</script>

<Modal onClose={onCancel} system>
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="storage-dialog-title">
    <div class="panel-header">
      <p id="storage-dialog-title" class="panel-title">{t("downloads.storageDialog.title")}</p>
    </div>
    <div class="panel-body">
      <p class="panel-message">
        {t("downloads.storageDialog.message")}
      </p>
    </div>
    <div class="panel-footer">
      <button class="btn-cancel"  onclick={onCancel}>{t("common.cancel")}</button>
      <button class="btn-confirm" onclick={onConfirm}>{t("downloads.storageDialog.confirm")}</button>
    </div>
  </div>
</Modal>

<style>

  .panel {
    background: var(--bg-surface);
    border: 1px solid var(--border-base);
    border-radius: var(--radius-2xl);
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
    width: min(380px, calc(100vw - 40px));
    overflow: hidden;
    animation: s-scale-in 0.2s cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  .panel-header {
    padding: var(--sp-4) var(--sp-5) var(--sp-3);
    border-bottom: 1px solid var(--border-dim);
  }
  .panel-title {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    color: var(--text-primary);
    letter-spacing: 0.01em;
  }

  .panel-body { padding: var(--sp-4) var(--sp-5); }
  .panel-message {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--text-xs);
    color: var(--text-muted);
    letter-spacing: var(--tracking-wide);
    line-height: var(--leading-snug);
  }

  .panel-footer {
    padding: var(--sp-3) var(--sp-5);
    border-top: 1px solid var(--border-dim);
    display: flex; justify-content: flex-end; gap: var(--sp-2);
  }

  .btn-cancel, .btn-confirm {
    font-family: var(--font-ui);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-wide);
    padding: 5px var(--sp-3);
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background var(--t-base), color var(--t-base), border-color var(--t-base);
  }
  .btn-cancel {
    border: 1px solid var(--border-dim);
    background: none;
    color: var(--text-muted);
  }
  .btn-cancel:hover { color: var(--text-primary); border-color: var(--border-strong); }

  .btn-confirm {
    border: 1px solid color-mix(in srgb, var(--color-error) 40%, transparent);
    background: color-mix(in srgb, var(--color-error) 10%, transparent);
    color: var(--color-error);
  }
  .btn-confirm:hover {
    background: color-mix(in srgb, var(--color-error) 18%, transparent);
    border-color: color-mix(in srgb, var(--color-error) 60%, transparent);
  }
</style>