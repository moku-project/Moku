<script lang="ts" generics="T extends string">
  import type { Snippet } from "svelte";
  import { settingsState } from "#lib/state/settings.svelte.ts";

  interface Props {
    tabs:     readonly T[];
    active:   T;
    onselect: (id: T) => void;
    tab:      Snippet<[T]>;
  }

  let { tabs, active, onselect, tab }: Props = $props();

  const anims = $derived(settingsState.settings.qolAnimations ?? true);

  let root = $state<HTMLDivElement>();
  let box  = $state({ left: 0, width: 0 });

  function measure() {
    const el = root?.querySelector<HTMLElement>(".tab.active");
    if (el) box = { left: el.offsetLeft, width: el.offsetWidth };
  }

  $effect(() => { active; if (anims) measure(); });

  // Labels change width as counts and fonts load, which moves the active tab without changing it.
  $effect(() => {
    if (!root || !anims) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  });
</script>

<div class="tabs" class:tabs-anims={anims} bind:this={root}>
  {#if anims && box.width > 0}
    <div class="tab-slide-indicator" style="transform:translateX({box.left}px);width:{box.width}px" aria-hidden="true"></div>
  {/if}
  {#each tabs as id (id)}
    <button class="tab" class:active={id === active} onclick={() => onselect(id)}>{@render tab(id)}</button>
  {/each}
</div>

<style>
  .tabs { display: flex; gap: 2px; background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md); padding: 2px; position: relative; }
  .tab-slide-indicator { position: absolute; top: 2px; bottom: 2px; left: 0; border-radius: var(--radius-sm); background: var(--accent-muted); border: 1px solid var(--accent-dim); pointer-events: none; z-index: 0; transition: transform 0.22s cubic-bezier(0.16,1,0.3,1), width 0.22s cubic-bezier(0.16,1,0.3,1); }
  .tab { position: relative; z-index: 1; display: flex; align-items: center; gap: 5px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); text-transform: uppercase; padding: 4px 10px; border-radius: var(--radius-sm); color: var(--text-faint); white-space: nowrap; transition: background var(--t-base), color var(--t-base); border: 1px solid transparent; }
  .tab:hover { color: var(--text-muted); }
  .tab.active { color: var(--accent-fg); background: var(--accent-muted); border-color: var(--accent-dim); }
  .tabs-anims .tab.active { background: transparent; border-color: transparent; }
</style>
