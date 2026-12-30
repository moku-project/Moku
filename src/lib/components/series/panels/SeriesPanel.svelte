<script lang="ts">
  import type { Snippet } from "svelte";
  import Modal from "#lib/components/shared/ui/Modal.svelte";
  import CloseButton from "#lib/components/shared/ui/CloseButton.svelte";

  interface Props {
    title:     string;
    subtitle?: string;
    maxHeight: number;
    onClose:   () => void;
    children:  Snippet;
  }
  const { title, subtitle, maxHeight, onClose, children }: Props = $props();
</script>

<Modal {onClose}>
  <div class="modal" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" style="--max-h: {maxHeight}px">
    <div class="modal-header">
      <div class="header-left">
        <span class="modal-title">{title}</span>
        {#if subtitle}<span class="modal-subtitle">{subtitle}</span>{/if}
      </div>
      <CloseButton onclick={onClose} />
    </div>
    {@render children()}
  </div>
</Modal>

<style>
  .modal {
    width: min(540px, calc(100vw - 40px));
    max-height: min(var(--max-h), calc(100vh - 72px));
    display: flex; flex-direction: column;
    background: var(--bg-surface); border: 1px solid var(--edge-base);
    border-radius: var(--radius-xl); overflow: hidden;
    box-shadow: 0 0 0 1px rgba(255,255,255,0.04) inset, 0 24px 64px rgba(0,0,0,0.6);
    animation: scaleIn var(--t-base) backwards;
  }
  .modal-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: var(--sp-4) var(--sp-4) var(--sp-4) var(--sp-5);
    border-bottom: 1px solid var(--border-dim); flex-shrink: 0;
  }
  .header-left { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .modal-title    { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); }
  .modal-subtitle { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
