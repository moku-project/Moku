<script lang="ts">
  import { getTapZoneCells } from "#lib/components/media/manga/lib/tapZones.ts";
  import type { TapZoneInvert, TapZoneLayout } from "#lib/types/settings.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    layout: TapZoneLayout;
    invert: TapZoneInvert;
    rtl: boolean;
    visible: boolean;
  }

  let { layout, invert, rtl, visible }: Props = $props();
  const cells = $derived(getTapZoneCells(layout, invert, rtl));

  function actionLabel(action: (typeof cells)[number]["action"]): string {
    if (action === "previous") return t("reader.settings.tapZonePrevious");
    if (action === "next") return t("reader.settings.tapZoneNext");
    if (action === "menu") return t("reader.settings.tapZoneMenu");
    return t("reader.settings.tapZoneDisabled");
  }
</script>

<div class="tap-zone-preview" class:visible aria-hidden="true">
  {#each cells as cell (`${cell.column}-${cell.row}`)}
    <div class="tap-zone-cell" style={`grid-column:${cell.column + 1};grid-row:${cell.row + 1}`}>
      <span>{actionLabel(cell.action)}</span>
    </div>
  {/each}
</div>

<style>
  .tap-zone-preview {
    position: absolute;
    inset: 0;
    z-index: 4;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    pointer-events: none;
    opacity: 0;
    visibility: hidden;
    transition: opacity 180ms ease, visibility 180ms ease;
  }

  .tap-zone-preview.visible {
    opacity: 1;
    visibility: visible;
  }

  .tap-zone-cell {
    display: grid;
    place-items: center;
    border: 1px solid rgb(255 255 255 / 35%);
    background: rgb(0 0 0 / 22%);
    color: white;
    text-shadow: 0 1px 3px black;
    font-family: var(--font-ui);
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.2;
  }

  .tap-zone-cell span {
    border-radius: 999px;
    background: rgb(0 0 0 / 48%);
    padding: 0.3rem 0.65rem;
  }
</style>
