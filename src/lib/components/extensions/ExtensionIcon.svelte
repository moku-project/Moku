<script lang="ts">
  import { PuzzlePiece } from "phosphor-svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";

  interface Props {
    src?:   string | null;
    alt?:   string;
    size?:  number;
    class?: string;
  }
  let { src, alt = "", size, class: cls = "ext-icon" }: Props = $props();
  // Without a size the class sets it, as on extension cards.
  const box = $derived(size ? `width:${size}px;height:${size}px` : "width:32px;height:32px");

  let failed = $state(false);
  $effect(() => { src; failed = false; });
</script>

{#if src && !failed}
  <Thumbnail {src} {alt} class={cls} style={size ? box : undefined} onerror={() => (failed = true)} />
{:else}
  <div class="{cls} ext-icon-fallback" style={box} aria-label={alt}>
    <PuzzlePiece size={Math.round((size ?? 32) * 0.52)} weight="fill" />
  </div>
{/if}

<style>
  .ext-icon-fallback {
    display: flex; align-items: center; justify-content: center;
    border-radius: var(--radius-md);
    background: var(--bg-raised);
    border: 1px solid var(--border-dim);
    color: var(--text-faint);
    flex-shrink: 0;
  }
</style>
