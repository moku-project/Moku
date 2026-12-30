<script lang="ts">
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import { trackerState } from "#lib/state/trackers.svelte.ts";

  interface Props {
    trackerKey: string;
    size?: number;
    class?: string;
  }
  let { trackerKey, size = 20, class: cls = "" }: Props = $props();

  const iconUrl = $derived(trackerState.byKey(trackerKey)?.iconUrl ?? null);

  let imgFailed = $derived.by(() => { iconUrl; return false; });
</script>

{#if iconUrl && !imgFailed}
  <span class="trk-logo trk-logo-img {cls}" style="width:{size}px;height:{size}px">
    <Thumbnail src={iconUrl} alt="" class="trk-logo-img-el" width={size} onerror={() => (imgFailed = true)} />
  </span>
{:else}
  <span
    class="trk-logo trk-logo-generic {cls}"
    style="width:{size}px;height:{size}px;font-size:{Math.round(size * 0.52)}px"
    aria-hidden="true"
  >{trackerKey.charAt(0).toUpperCase()}</span>
{/if}

<style>
  .trk-logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .trk-logo-img { border-radius: var(--radius-sm); overflow: hidden; }
  .trk-logo-img :global(.trk-logo-img-el) {
    width: 100%; height: 100%; object-fit: contain; display: block;
  }

  .trk-logo-generic {
    border-radius: var(--radius-sm);
    background: var(--bg-raised);
    border: 1px solid var(--edge-dim);
    color: var(--text-muted);
    font-family: var(--font-ui);
    font-weight: 600;
  }
</style>
