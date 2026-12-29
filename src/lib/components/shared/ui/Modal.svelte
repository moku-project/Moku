<script lang="ts" module>
  const open: HTMLElement[] = [];
</script>

<script lang="ts">
  import { onMount, type Snippet } from "svelte";

  interface Props {
    onClose:      () => void;
    // While false, Escape and clicks outside do nothing, for work that can't be walked away from.
    dismissible?: boolean;
    // Above the app's other overlays, for prompts that must be answered.
    system?:      boolean;
    leaving?:     boolean;
    children:     Snippet;
  }
  let { onClose, dismissible = true, system = false, leaving = false, children }: Props = $props();

  let root: HTMLDivElement;

  // Handled here so a field or menu inside can take Escape first, and the page underneath never sees it.
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.stopPropagation();
    if (dismissible) onClose();
  }

  onMount(() => {
    open.push(root);
    const before = document.activeElement as HTMLElement | null;
    if (!root.contains(document.activeElement)) (root.querySelector<HTMLElement>("[role=dialog][tabindex]") ?? root).focus({ preventScroll: true });
    // Escape pressed while focus is outside every dialog still closes the top one.
    const onWindowKey = (e: KeyboardEvent) => { if (open.at(-1) === root && !root.contains(e.target as Node)) onKeydown(e); };
    window.addEventListener("keydown", onWindowKey);
    return () => {
      window.removeEventListener("keydown", onWindowKey);
      open.splice(open.indexOf(root), 1);
      before?.focus?.({ preventScroll: true });
    };
  });
</script>

<div bind:this={root} class="modal-root" class:system class:leaving tabindex="-1" role="presentation"
  onkeydown={onKeydown}
  onmousedown={(e) => { if (e.target === e.currentTarget && dismissible) onClose(); }}>
  {@render children()}
</div>

<style>
  .modal-root {
    position: fixed; inset: 0; z-index: var(--z-modal);
    display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
    outline: none;
    animation: modal-in 0.12s ease backwards;
  }
  .modal-root.system { z-index: var(--z-system); }
  .modal-root :global([role="dialog"]:focus) { outline: none; }
  .modal-root.leaving { animation: modal-out 0.2s ease both; pointer-events: none; }
  @keyframes modal-in  { from { opacity: 0 } }
  @keyframes modal-out { to   { opacity: 0 } }
  @media (prefers-reduced-motion: reduce) { .modal-root { animation: none; } }
</style>
