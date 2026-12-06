<script lang="ts">
  import { onDestroy } from "svelte";
  import {
    X, Check, Trash, PencilSimple,
    Rows, BookOpen, MonitorPlay, Sparkle, Prohibit,
    ArrowsLeftRight, ArrowsIn, ArrowsOut, ArrowsVertical, ArrowsHorizontal,
  } from "phosphor-svelte";
  import type { ReaderSettings, ReaderPreset } from "#lib/state/mangaReader.svelte.ts";
  import type { FitMode, TapZoneInvert, TapZoneLayout } from "#lib/types/settings.ts";
  import { settingsState, updateSettings }     from "#lib/state/settings.svelte.ts";
  import { readerState, PAGE_STYLES, TRANSITIONS, ZOOM_MIN, ZOOM_MAX } from "#lib/state/mangaReader.svelte.ts";
  import MediaSettingsPanel from "#lib/components/media/shared/MediaSettingsPanel.svelte";
  import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";
  import { TAP_ZONE_LAYOUT_OPTIONS, TAP_ZONE_INVERT_OPTIONS } from "#lib/components/media/manga/lib/tapZones.ts";

  interface Props {
    fit:                  FitMode;
    style:                string;
    rawStyle:              string;
    transition:           string;
    rtl:                  boolean;
    zoom:                 number;
    zoomPct:              number;
    tapZoneLayout:        TapZoneLayout;
    tapZoneInvert:        TapZoneInvert;
    perMangaEnabled:      boolean;
    onTogglePerManga:     () => void;
    onSavePreset:         (name: string) => void;
    onApplyPreset:        (settings: ReaderSettings) => void;
    onUpdatePreset:       (id: string, patch: Partial<Pick<ReaderPreset, "name" | "settings">>) => void;
    onDeletePreset:       (id: string) => void;
    onApplySettings:      (patch: Partial<ReaderSettings>) => void;
    onSetZoom:            (zoom: number) => void;
    onClampZoom:          (z: number) => number;
    onTapZonesHover:      (source: "pointer" | "focus", hovered: boolean) => void;
    barPosition:          "top" | "left" | "right";
  }

  const {
    fit, style, rawStyle, transition, rtl, zoom, zoomPct, tapZoneLayout, tapZoneInvert,
    perMangaEnabled, onTogglePerManga,
    onSavePreset, onApplyPreset, onUpdatePreset, onDeletePreset,
    onApplySettings,
    onSetZoom, onClampZoom,
    onTapZonesHover,
    barPosition,
  }: Props = $props();

  const presets = $derived(settingsState.settings.readerPresets ?? []);
  const effectiveSettings = $derived.by(() => {
    const mangaId  = readerState.activeManga?.id;
    const override = mangaId != null ? (settingsState.settings.mangaReaderSettings ?? {})[mangaId] : undefined;
    return override ? { ...settingsState.settings, ...override } : settingsState.settings;
  });
  const zoomMin = $derived(effectiveSettings.readerZoomMinFit ? 1 : ZOOM_MIN);

  let presetSaving    = $state(false);
  let presetNameInput = $state("");
  let presetEditId    = $state<string | null>(null);
  let presetEditName  = $state("");

  function close() {
    readerState.presetOpen = false;
    presetSaving    = false;
    presetNameInput = "";
    presetEditId    = null;
  }

  function handleTapZoneFocusIn(event: FocusEvent) {
    if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) {
      onTapZonesHover("focus", true);
    }
  }

  function handleTapZoneFocusOut(event: FocusEvent) {
    const group = event.currentTarget;
    if (group instanceof HTMLElement && !group.contains(event.relatedTarget as Node | null)) {
      onTapZonesHover("focus", false);
    }
  }

  onDestroy(() => {
    onTapZonesHover("pointer", false);
    onTapZonesHover("focus", false);
  });

  function commitSavePreset() {
    if (!presetNameInput.trim()) return;
    onSavePreset(presetNameInput.trim());
    presetSaving    = false;
    presetNameInput = "";
  }

  function commitRenamePreset() {
    if (!presetEditId || !presetEditName.trim()) return;
    onUpdatePreset(presetEditId, { name: presetEditName.trim() });
    presetEditId   = null;
    presetEditName = "";
  }

  function describeSettings(s: ReaderSettings): string {
    const parts = [s.pageStyle ?? "auto", s.fitMode ?? "width", (s.readingDirection ?? "ltr") === "rtl" ? t("reader.settings.rtlShort") : t("reader.settings.ltrShort")];
    if ((s.readerZoom ?? 1) !== 1.0) parts.push(`${Math.round((s.readerZoom ?? 1) * 100)}%`);
    if (s.pageStyle === "paged" && s.doublePage) parts.push(t("reader.settings.doublePage"));
    if (s.offsetDoubleSpreads) parts.push(t("reader.settings.singleCoverPage"));
    if (s.readerZoomMinFit) parts.push(t("reader.settings.minimumZoomFit"));
    if (!s.pageGap) parts.push(t("reader.settings.noGap"));
    return parts.join(" · ");
  }

  function setZoom(v: number) {
    onSetZoom(onClampZoom(v));
  }

  function toggleZoomMinFit() {
    const enabled = !(effectiveSettings.readerZoomMinFit ?? false);
    if (enabled && zoom < 1) onSetZoom(1);
    onApplySettings({ readerZoomMinFit: enabled });
  }

  const fitOptions: { value: FitMode; label: MessageKey; icon: any }[] = [
    { value: "width",    label: "reader.settings.fitWidth",    icon: ArrowsLeftRight },
    { value: "height",   label: "reader.settings.fitHeight",   icon: ArrowsVertical },
    { value: "screen",   label: "reader.settings.fitScreen",   icon: ArrowsIn },
    { value: "original", label: "reader.settings.fitOriginal", icon: ArrowsOut },
  ];

  const styleOptions: { value: string; label: MessageKey; icon: any }[] = [
    { value: "auto",      label: "reader.settings.layoutAuto",   icon: Sparkle },
    { value: "paged",     label: "reader.settings.layoutPaged",  icon: BookOpen },
    { value: "strip",     label: "reader.settings.layoutStrip",  icon: Rows },
  ];

  const transitionOptions: { value: string; label: MessageKey; icon: any }[] = [
    { value: "none",  label: "common.none",                     icon: Prohibit },
    { value: "fade",  label: "reader.settings.transitionFade",  icon: MonitorPlay },
    { value: "slide", label: "reader.settings.transitionSlide", icon: ArrowsHorizontal },
    { value: "flip",  label: "reader.settings.transitionTurn",  icon: ArrowsLeftRight },
  ];

  const autoScroll = $derived(settingsState.settings.autoScroll ?? false);
</script>

<MediaSettingsPanel
  title={t("reader.settings.title")}
  subtitle={readerState.activeManga?.title}
  {barPosition}
  onClose={close}
>
  <div class="msp-group">
    <p class="msp-label">{t("reader.settings.layout")}</p>
    <div class="msp-tiles msp-layout-tiles">
      {#each styleOptions as o}
        {@const Icon = o.icon}
        <button class="msp-tile" class:on={rawStyle === o.value}
          onclick={() => onApplySettings({ pageStyle: o.value as typeof PAGE_STYLES[number] })}>
          <Icon size={17} weight={rawStyle === o.value ? "fill" : "light"} />
          <span class="msp-tile-label">{t(o.label)}</span>
        </button>
      {/each}
    </div>

    {#if rawStyle === "paged"}
      <div class="msp-row">
        <span>{t("reader.settings.doublePage")}</span>
        <button class="msp-toggle" class:on={effectiveSettings.doublePage ?? false}
          role="switch" aria-checked={effectiveSettings.doublePage ?? false} aria-label={t("reader.settings.doublePage")}
          onclick={() => onApplySettings({ doublePage: !(effectiveSettings.doublePage ?? false) })}
        ><span class="msp-toggle-knob"></span></button>
      </div>
    {/if}
    {#if style === "double"}
      <div class="msp-row">
        <span>{t("reader.settings.singleCoverPage")}</span>
        <button class="msp-toggle" class:on={effectiveSettings.offsetDoubleSpreads}
          role="switch" aria-checked={effectiveSettings.offsetDoubleSpreads} aria-label={t("reader.settings.singleCoverPage")}
          onclick={() => onApplySettings({ offsetDoubleSpreads: !effectiveSettings.offsetDoubleSpreads })}
        ><span class="msp-toggle-knob"></span></button>
      </div>
    {/if}
    {#if style === "longstrip"}
      <div class="msp-row">
        <span>{t("reader.settings.pageGap")}</span>
        <button class="msp-toggle" class:on={effectiveSettings.pageGap ?? true}
          role="switch" aria-checked={effectiveSettings.pageGap ?? true} aria-label={t("reader.settings.gapBetweenPages")}
          onclick={() => onApplySettings({ pageGap: !(effectiveSettings.pageGap ?? true) })}
        ><span class="msp-toggle-knob"></span></button>
      </div>
      <div class="msp-row">
        <span>{t("reader.settings.autoNextChapter")}</span>
        <button class="msp-toggle" class:on={settingsState.settings.autoNextChapter ?? false}
          role="switch" aria-checked={settingsState.settings.autoNextChapter ?? false} aria-label={t("reader.settings.autoNextChapter")}
          onclick={() => updateSettings({ autoNextChapter: !(settingsState.settings.autoNextChapter ?? false) })}
        ><span class="msp-toggle-knob"></span></button>
      </div>
      <div class="msp-row">
        <span>{t("reader.settings.autoScroll")}</span>
        <button class="msp-toggle" class:on={autoScroll}
          role="switch" aria-checked={autoScroll} aria-label={t("reader.settings.autoScroll")}
          onclick={() => updateSettings({ autoScroll: !autoScroll })}
        ><span class="msp-toggle-knob"></span></button>
      </div>
      {#if autoScroll}
        <div class="msp-row">
          <span>{t("reader.settings.scrollSpeed")}</span>
          <input class="msp-slider" type="range" min={1} max={30} step={1}
            value={settingsState.settings.autoScrollSpeed ?? 5}
            oninput={(e) => updateSettings({ autoScrollSpeed: Number(e.currentTarget.value) })} />
          <span class="msp-readout">{settingsState.settings.autoScrollSpeed ?? 5}</span>
        </div>
      {/if}
    {/if}
    <div class="msp-tap-zones" role="group" aria-label={t("reader.settings.tapZones")}
      onmouseenter={() => onTapZonesHover("pointer", true)} onmouseleave={() => onTapZonesHover("pointer", false)}
      onpointerdown={() => onTapZonesHover("focus", false)}
      onfocusin={handleTapZoneFocusIn} onfocusout={handleTapZoneFocusOut}>
      <div class="msp-tap-zone-set">
        <p class="msp-label">{t("reader.settings.tapZones")}</p>
        <div class="msp-zone-grid">
          {#each TAP_ZONE_LAYOUT_OPTIONS as [value, label]}
            <button class="msp-seg-btn" class:on={tapZoneLayout === value}
              aria-pressed={tapZoneLayout === value}
              onclick={() => onApplySettings({ tapZoneLayout: value })}>
              {t(label)}
            </button>
          {/each}
        </div>
      </div>
      <div class="msp-tap-zone-set">
        <p class="msp-label">{t("reader.settings.tapZoneInvert")}</p>
        <div class="msp-seg">
          {#each TAP_ZONE_INVERT_OPTIONS as [value, label]}
            <button class="msp-seg-btn" class:on={tapZoneInvert === value}
              aria-pressed={tapZoneInvert === value}
              onclick={() => onApplySettings({ tapZoneInvert: value })}>
              {t(label)}
            </button>
          {/each}
        </div>
      </div>
      <p class="msp-hint">{t("reader.settings.tapZonesDesc")}</p>
    </div>
  </div>

  <div class="msp-group">
    <p class="msp-label">{t("reader.settings.transition")}</p>
    <div class="msp-tiles">
      {#each transitionOptions as o}
        {@const Icon = o.icon}
        <button class="msp-tile" class:on={transition === o.value}
          onclick={() => onApplySettings({ transition: o.value as typeof TRANSITIONS[number] })}>
          <Icon size={17} weight={transition === o.value ? "fill" : "light"} />
          <span class="msp-tile-label">{t(o.label)}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="msp-group">
    <p class="msp-label">{t("reader.settings.fit")}</p>
    <div class="msp-tiles">
      {#each fitOptions as o}
        {@const Icon = o.icon}
        <button class="msp-tile" class:on={fit === o.value}
          onclick={() => onApplySettings({ fitMode: o.value })}>
          <Icon size={17} weight={fit === o.value ? "fill" : "light"} />
          <span class="msp-tile-label">{t(o.label)}</span>
        </button>
      {/each}
    </div>
  </div>

  <div class="msp-group">
    <p class="msp-label">{t("reader.settings.direction")}</p>
    <div class="msp-seg">
      <button class="msp-seg-btn" class:on={!rtl} onclick={() => onApplySettings({ readingDirection: "ltr" })}>
        <ArrowsHorizontal size={13} weight="light" /> {t("reader.settings.leftToRight")}
      </button>
      <button class="msp-seg-btn" class:on={rtl} onclick={() => onApplySettings({ readingDirection: "rtl" })}>
        <ArrowsHorizontal size={13} weight="light" style="transform:scaleX(-1)" /> {t("reader.settings.rightToLeft")}
      </button>
    </div>
  </div>

  <div class="msp-group">
    <div class="msp-row">
      <p class="msp-label">{t("reader.settings.zoom")}</p>
      <span class="msp-readout">{zoomPct}%</span>
    </div>
    <div class="msp-row">
      <div class="msp-stepper">
        <button aria-label={t("reader.controls.zoomOut")} onclick={() => setZoom(zoom - 0.1)} disabled={zoom <= zoomMin}>−</button>
      </div>
      <input class="msp-slider" type="range"
        min={Math.round(zoomMin * 100)} max={Math.round(ZOOM_MAX * 100)} step={5}
        value={zoomPct} oninput={(e) => setZoom(Number(e.currentTarget.value) / 100)} />
      <div class="msp-stepper">
        <button aria-label={t("reader.controls.zoomIn")} onclick={() => setZoom(zoom + 0.1)} disabled={zoom >= ZOOM_MAX}>+</button>
      </div>
    </div>
    <div class="msp-row">
      <span>{t("reader.settings.minimumZoomFit")}</span>
      <button class="msp-toggle" class:on={effectiveSettings.readerZoomMinFit ?? false}
        role="switch" aria-checked={effectiveSettings.readerZoomMinFit ?? false} aria-label={t("reader.settings.minimumZoomFit")}
        onclick={toggleZoomMinFit}
      ><span class="msp-toggle-knob"></span></button>
    </div>
  </div>

  <div class="msp-group">
    <p class="msp-label">{t("reader.settings.image")}</p>
    <div class="msp-row">
      <span>{t("reader.settings.optimizeContrast")}</span>
      <button class="msp-toggle" class:on={effectiveSettings.optimizeContrast}
        role="switch" aria-checked={effectiveSettings.optimizeContrast} aria-label={t("reader.settings.optimizeContrast")}
        onclick={() => onApplySettings({ optimizeContrast: !effectiveSettings.optimizeContrast })}
      ><span class="msp-toggle-knob"></span></button>
    </div>
    <div class="msp-row">
      <span>{t("reader.settings.pinchZoom")}<span class="msp-badge">{t("reader.settings.beta")}</span></span>
      <button class="msp-toggle" class:on={settingsState.settings.pinchZoom ?? false}
        role="switch" aria-checked={settingsState.settings.pinchZoom ?? false} aria-label={t("reader.settings.pinchZoom")}
        onclick={() => updateSettings({ pinchZoom: !(settingsState.settings.pinchZoom ?? false) })}
      ><span class="msp-toggle-knob"></span></button>
    </div>
    <div class="msp-row">
      <span>{t("reader.settings.markReadOnAdvance")}</span>
      <button class="msp-toggle" class:on={settingsState.settings.markReadOnNext ?? true}
        role="switch" aria-checked={settingsState.settings.markReadOnNext ?? true} aria-label={t("reader.settings.markReadOnChapterAdvance")}
        onclick={() => updateSettings({ markReadOnNext: !(settingsState.settings.markReadOnNext ?? true) })}
      ><span class="msp-toggle-knob"></span></button>
    </div>
  </div>

  {#if readerState.activeManga}
    <div class="msp-group">
      <div class="msp-row">
        <span>{t("reader.settings.perManga")}</span>
        <button class="msp-toggle" class:on={perMangaEnabled}
          role="switch" aria-checked={perMangaEnabled} aria-label={t("reader.settings.perManga")}
          onclick={onTogglePerManga}
        ><span class="msp-toggle-knob"></span></button>
      </div>
      <p class="msp-hint">{t("reader.settings.perMangaDesc")}</p>
    </div>
  {/if}

  <div class="msp-hr"></div>

  <div class="msp-group">
    <div class="msp-row">
      <p class="msp-label">{t("reader.settings.presets")}</p>
      {#if !presetSaving}
        <button class="rp-new" onclick={() => { presetSaving = true; presetNameInput = ""; }}>+ {t("reader.settings.saveCurrent")}</button>
      {/if}
    </div>

    {#if presetSaving}
      <div class="rp-name">
        <input class="rp-input" placeholder={t("reader.settings.presetName")} bind:value={presetNameInput}
          onkeydown={(e) => { if (e.key === "Enter") commitSavePreset(); if (e.key === "Escape") presetSaving = false; }} />
        <button class="rp-icon" aria-label={t("common.confirm")} disabled={!presetNameInput.trim()} onclick={commitSavePreset}><Check size={12} weight="bold" /></button>
        <button class="rp-icon" aria-label={t("common.cancel")} onclick={() => (presetSaving = false)}><X size={12} weight="light" /></button>
      </div>
    {/if}

    {#if presets.length === 0 && !presetSaving}
      <p class="rp-empty">{t("reader.settings.noPresets")}</p>
    {:else}
      <div class="rp-list">
        {#each presets as p (p.id)}
          {#if presetEditId === p.id}
            <div class="rp-name">
              <input class="rp-input" bind:value={presetEditName}
                onkeydown={(e) => { if (e.key === "Enter") commitRenamePreset(); if (e.key === "Escape") presetEditId = null; }} />
              <button class="rp-icon" aria-label={t("common.confirm")} disabled={!presetEditName.trim()} onclick={commitRenamePreset}><Check size={12} weight="bold" /></button>
              <button class="rp-icon" aria-label={t("common.cancel")} onclick={() => (presetEditId = null)}><X size={12} weight="light" /></button>
            </div>
          {:else}
            <div class="rp-row">
              <button class="rp-apply" onclick={() => { onApplyPreset(p.settings); close(); }}>
                <span class="rp-name-txt">{p.name}</span>
                <span class="rp-desc">{describeSettings(p.settings)}</span>
              </button>
              <button class="rp-icon" title={t("common.rename")} onclick={() => { presetEditId = p.id; presetEditName = p.name; }}><PencilSimple size={12} weight="regular" /></button>
              <button class="rp-icon danger" title={t("common.delete")} onclick={() => onDeletePreset(p.id)}><Trash size={12} weight="regular" /></button>
            </div>
          {/if}
        {/each}
      </div>
    {/if}
  </div>
</MediaSettingsPanel>

<style>
  .msp-layout-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .msp-seg-btn { display: flex; align-items: center; justify-content: center; gap: 5px; }
  .msp-tap-zones { display: flex; flex-direction: column; gap: var(--sp-2); }
  .msp-tap-zone-set { display: flex; flex-direction: column; gap: var(--sp-1); }
  .msp-zone-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 3px;
    padding: 3px;
    background: color-mix(in srgb, var(--bg-void) 45%, transparent);
    border: 1px solid var(--frost-border);
    border-radius: var(--radius-md);
  }
  .msp-zone-grid .msp-seg-btn { min-width: 0; min-height: 28px; padding: 5px 3px; line-height: 1.2; }

  .rp-new {
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--accent-fg); letter-spacing: var(--tracking-wide);
    background: none; border: none; cursor: pointer;
    padding: 2px 6px; border-radius: var(--radius-sm);
    transition: background var(--t-fast);
  }
  .rp-new:hover { background: var(--accent-muted); }

  .rp-name { display: flex; align-items: center; gap: 4px; }
  .rp-input {
    flex: 1; min-width: 0;
    background: color-mix(in srgb, var(--bg-void) 45%, transparent);
    border: 1px solid var(--frost-border); border-radius: var(--radius-sm);
    padding: 5px 8px; font-family: inherit; font-size: var(--text-xs);
    color: var(--text-primary); outline: none;
    transition: border-color var(--t-base);
  }
  .rp-input:focus { border-color: var(--accent-dim); }

  .rp-list { display: flex; flex-direction: column; gap: 2px; }
  .rp-row { display: flex; align-items: center; gap: 2px; }
  .rp-apply {
    flex: 1; min-width: 0;
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    padding: 6px var(--sp-2); border-radius: var(--radius-md);
    background: none; border: none; cursor: pointer; text-align: left;
    transition: background var(--t-fast);
  }
  .rp-apply:hover { background: color-mix(in srgb, #fff 6%, transparent); }
  .rp-name-txt {
    font-size: var(--text-xs); color: var(--text-secondary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px;
  }
  .rp-desc {
    font-family: var(--font-ui); font-size: 10px; color: var(--text-faint);
    letter-spacing: var(--tracking-wide);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 210px;
  }
  .rp-icon {
    display: flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; border-radius: var(--radius-sm);
    border: none; background: none; color: var(--text-faint); cursor: pointer; flex-shrink: 0;
    transition: color var(--t-fast), background var(--t-fast);
  }
  .rp-icon:hover:not(:disabled) { color: var(--text-primary); background: color-mix(in srgb, #fff 8%, transparent); }
  .rp-icon:disabled { opacity: 0.3; cursor: default; }
  .rp-icon.danger:hover { color: var(--color-error); background: color-mix(in srgb, var(--color-error) 12%, transparent); }

  .rp-empty {
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint);
    margin: 0; padding: var(--sp-1) 0; text-align: center;
  }
  .msp-hint {
    margin: -4px 0 0;
    color: var(--text-faint);
    font-size: var(--text-2xs);
    line-height: 1.4;
  }
</style>
