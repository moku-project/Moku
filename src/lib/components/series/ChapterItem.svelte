<script lang="ts">
  import { Download, CheckSquare, Square, CircleNotch, Trash, BookmarkSimple, CaretDown } from 'phosphor-svelte'
  import { longPress } from '#lib/core/ui/touchscreen.ts'
  import { cellTabIndex, getGridCell, openMenuOn } from '#lib/components/shared/ui/gridCell.ts'
  import { matchesItemKeybind } from '#lib/core/keybinds/keybindEngine.ts'
  import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import type { UnitProgress } from '#lib/core/mediaUnits.ts'
  import type { Chapter } from '#lib/types/index.ts'
  import { t, currentLocale } from '#lib/i18n/index.svelte.ts'

  interface Props {
    ch:            Chapter
    layout:        'row' | 'tile'
    selected:      boolean
    // While anything is selected, the checkboxes stay visible and a click selects.
    selecting:     boolean
    enqueueing:    boolean
    isLocal:       boolean
    progress:      UnitProgress | null
    // Shown when the chapter has no name of its own, such as "Ch.12".
    fallbackName:  string
    scanHue?:      number
    // Read when any copy of the chapter is, so the entry matches the progress counts.
    read:          boolean
    // 1 for another copy shown beneath its chapter's entry.
    depth:         0 | 1
    // On an entry with copies from other scanlators: how many there are in all, and whether they're shown.
    versionCount:  number
    expanded:      boolean
    // Each copy's scanlator and colour, marked along a tile's bottom edge.
    versionScans:  { name: string; hue?: number }[]
    onExpand:      (open: boolean) => void
    onPress:       (e: MouseEvent) => void
    onToggle:      (e: MouseEvent) => void
    onEnqueue:     (e: MouseEvent) => void
    onDelete:      () => void
    onMenu:        (x: number, y: number) => void
  }

  let { ch, layout, selected, selecting, enqueueing, isLocal, progress, fallbackName, scanHue, read, depth, versionCount, expanded, versionScans, onExpand, onPress, onToggle, onEnqueue, onDelete, onMenu }: Props = $props()

  const cell = getGridCell()
  // Side buttons stay out of the tab order inside a grid; they're in the right-click menu too.
  const sideTab = $derived(cell ? -1 : undefined)
  const binds = $derived({ ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds })

  const plain = (e: KeyboardEvent) => !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey
  function key(e: KeyboardEvent) {
    if (matchesItemKeybind(e, binds.libraryMenu)) { e.preventDefault(); openMenuOn(e.currentTarget as Element) }
    // In the list, Right shows an entry's other copies and Left hides them again, from the entry or from a copy.
    else if (layout === 'row' && plain(e) && e.key === 'ArrowRight' && versionCount > 1 && !expanded) { e.preventDefault(); onExpand(true) }
    else if (layout === 'row' && plain(e) && e.key === 'ArrowLeft' && (expanded || depth === 1)) { e.preventDefault(); onExpand(false) }
  }
  const versionsLabel = $derived(t('series.chapterList.versions', { count: versionCount }))

  function menu(e: MouseEvent) {
    e.preventDefault()
    onMenu(e.clientX, e.clientY)
  }

  function hold(node: HTMLElement) {
    return longPress(node, { onLongPress(e) { onMenu(e.clientX, e.clientY) } })
  }

  const number = $derived(ch.chapterNumber < 0 ? '–' : ch.chapterNumber % 1 === 0 ? ch.chapterNumber.toFixed(0) : ch.chapterNumber.toFixed(1))

  function clock(seconds: number): string {
    const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
    return `${h > 0 ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`
  }

  const progressLabel = $derived(
    !progress ? ''
      : progress.kind === 'page' ? t('series.chapterList.pageShort', { page: progress.page })
      : progress.kind === 'time' ? t('series.chapterList.timeLeft', { time: clock(progress.secondsLeft) })
      : t('series.chapterList.percentRead', { percent: Math.round(progress.fraction * 100) }),
  )
  const fraction = $derived(progress?.fraction ?? null)

  function formatDate(ts: string | null | undefined): string {
    if (!ts) return ''
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleDateString(currentLocale(), { year: 'numeric', month: 'short', day: 'numeric' })
  }
</script>

{#if layout === 'tile'}
  <button
    type="button"
    class="tile"
    class:read
    class:selected
    data-grid-focus
    tabindex={cellTabIndex(cell)}
    use:hold
    onclick={onPress}
    onkeydown={key}
    oncontextmenu={menu}
    title={[ch.name?.trim() || fallbackName, versionCount > 1 ? versionScans.map(v => v.name).join(', ') : ch.scanlator, progressLabel, ch.bookmarked ? t('series.chapterList.bookmarked') : ''].filter(Boolean).join(' · ')}
  >
    {#if selected}<span class="tile-check">✓</span>{/if}
    <span class="tile-num">{number}</span>
    {#if versionScans.some(v => v.hue != null)}
      <span class="tile-scans">{#each versionScans as v (v.name)}<span class="tile-scan scan-color" style:--scan-hue={v.hue}></span>{/each}</span>
    {/if}
    {#if ch.bookmarked && !enqueueing}<span class="tile-mark"><BookmarkSimple size={9} weight="fill" /></span>{/if}
    {#if ch.downloaded}<span class="tile-dl" title={t('series.chapterList.downloaded')}></span>{/if}
    {#if ch.read}<span class="tile-dot"></span>{/if}
    {#if enqueueing}<span class="tile-spinner"><CircleNotch size={10} weight="light" class="anim-spin" /></span>{/if}
    {#if fraction != null}<span class="bar" style:--p={fraction}></span>{/if}
  </button>
{:else}
  <!-- Right-clicking anywhere on the row opens its menu; from the keyboard, the main button opens it. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="row" class:read class:selected class:version={depth === 1} use:hold oncontextmenu={menu}>
    <button type="button" class="check" class:visible={selecting} tabindex={sideTab} onclick={onToggle} title={t('series.menu.select')}>
      {#if selected}<CheckSquare size={15} weight="fill" />{:else}<Square size={15} weight="light" />{/if}
    </button>
    <button type="button" class="main" data-grid-focus tabindex={cellTabIndex(cell)} onclick={onPress} onkeydown={key}>
      <span class="name">{ch.name?.trim() || fallbackName}</span>
      <span class="meta">
        {#if ch.uploadDate}<span class="meta-item">{formatDate(ch.uploadDate)}</span>{/if}
        {#if ch.scanlator}<span class="meta-item scan" style:--scan-hue={scanHue} class:scan-tinted={scanHue != null}>{ch.scanlator}</span>{/if}
        {#if progressLabel}<span class="meta-item progress">{progressLabel}</span>{/if}
      </span>
    </button>
    <div class="side">
      {#if versionCount > 1}
        <button type="button" class="versions" class:open={expanded} tabindex={sideTab} aria-expanded={expanded} title={versionsLabel}
          onclick={(e) => { e.stopPropagation(); onExpand(!expanded) }}>
          {versionCount}<CaretDown size={10} weight="bold" />
        </button>
      {/if}
      {#if ch.bookmarked}<BookmarkSimple size={13} weight="fill" class="mark-icon" aria-label={t('series.chapterList.bookmarked')} />{/if}
      {#if ch.read}<CheckSquare size={14} weight="light" class="read-icon" />{/if}
      {#if isLocal}
        {#if ch.downloaded}<Download size={13} weight="fill" class="dl-icon" />{/if}
      {:else if ch.downloaded}
        <Download size={13} weight="fill" class="dl-icon" />
        <button type="button" class="dl-btn dl-delete" tabindex={sideTab} onclick={(e) => { e.stopPropagation(); onDelete() }} title={t('series.menu.deleteDownload')}>
          <Trash size={13} weight="light" />
        </button>
      {:else if enqueueing}
        <CircleNotch size={14} weight="light" class="anim-spin enqueue-icon" />
      {:else}
        <button type="button" class="dl-btn" tabindex={sideTab} onclick={(e) => { e.stopPropagation(); onEnqueue(e) }} title={t('series.menu.download')}>
          <Download size={13} weight="light" />
        </button>
      {/if}
    </div>
    {#if fraction != null}<span class="bar" style:--p={fraction}></span>{/if}
  </div>
{/if}

<style>
  .row { position: relative; display: flex; align-items: center; min-height: 49px; box-sizing: border-box; padding: 0 var(--sp-4); border-bottom: 1px solid var(--border-dim); transition: background var(--t-fast); gap: var(--sp-3); }
  .row:hover { background: var(--bg-raised); }
  .row.read { opacity: 0.5; }
  .row.selected { background: color-mix(in srgb, var(--accent) 8%, transparent); }
  /* Another copy of the chapter above, indented under it with a guide line. */
  .row.version { padding-left: calc(var(--sp-4) + 18px); background: color-mix(in srgb, var(--bg-raised) 50%, transparent); }
  .row.version::before { content: ''; position: absolute; left: calc(var(--sp-4) + 6px); top: 0; bottom: 0; width: 1px; background: var(--border-strong); }

  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 0; text-align: left; cursor: pointer; border-radius: var(--radius-sm); }
  .main:focus-visible { outline: 2px solid var(--accent-fg); outline-offset: -2px; }
  .name { max-width: 100%; font-size: var(--text-sm); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; max-width: 100%; }
  .meta-item { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; }
  .scan { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--text-muted); }
  .progress { color: var(--accent-fg); }
  @supports (color: oklch(from red l c h)) {
    .scan-tinted { color: oklch(from var(--accent-fg) 0.78 max(c, 0.07) calc(h + var(--scan-hue, 0))); }
  }
  .versions { display: inline-flex; align-items: center; gap: 2px; height: 20px; padding: 0 6px; border-radius: 99px; border: 1px solid var(--border-strong); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted); }
  .versions:hover { color: var(--text-secondary); background: var(--bg-overlay); }
  .versions :global(svg) { transition: transform var(--t-fast); }
  .versions.open :global(svg) { transform: rotate(180deg); }
  :where(.side) :global(.mark-icon) { color: var(--accent-fg); }

  .side { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
  :where(.side) :global(.read-icon), :where(.side) :global(.enqueue-icon), :where(.side) :global(.dl-icon) { color: var(--text-faint); }
  .dl-btn { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: var(--radius-sm); color: var(--text-faint); transition: color var(--t-base), background var(--t-base); }
  .dl-btn:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .dl-delete { color: var(--color-error); }
  .dl-delete:hover { background: var(--color-error-bg); }

  .check {
    display: flex; align-items: center; justify-content: center;
    width: 20px; height: 20px; flex-shrink: 0;
    border-radius: var(--radius-sm); color: var(--text-faint); cursor: pointer;
    opacity: 0; transform: translateX(-6px); margin-right: -20px;
    transition: opacity var(--t-fast), transform var(--t-fast), color var(--t-fast);
  }
  .row:hover .check, .check.visible { opacity: 1; transform: translateX(0); margin-right: 0; }
  .row.selected .check { color: var(--accent-fg); }

  /* How far into an unfinished chapter or episode, along the bottom edge. */
  .bar { position: absolute; left: 0; bottom: 0; height: 2px; width: calc(var(--p) * 100%); background: var(--accent-fg); opacity: 0.7; pointer-events: none; }

  .tile { display: flex; width: 100%; align-items: center; justify-content: center; aspect-ratio: 1; border-radius: var(--radius-sm); background: var(--bg-raised); border: 1px solid var(--border-dim); font-family: var(--font-ui); color: var(--text-muted); cursor: pointer; position: relative; overflow: hidden; transition: background var(--t-fast), border-color var(--t-fast); }
  .tile:hover { background: var(--bg-overlay); border-color: var(--border-strong); }
  .tile:focus-visible { outline: 2px solid var(--accent-fg); outline-offset: 1px; }
  .tile.read { background: var(--color-read); color: var(--text-faint); border-color: transparent; }
  .tile.selected { background: var(--accent-muted); border-color: var(--accent-dim); }
  .tile-num { font-size: 10px; }
  /* One mark per copy, in its scanlator's colour. */
  .tile-scans { position: absolute; bottom: 4px; left: 22%; right: 22%; display: flex; gap: 2px; }
  .tile-scan { flex: 1; height: 2px; border-radius: 99px; }
  .tile.read .tile-scans { opacity: 0.5; }
  .tile-mark { position: absolute; top: 1px; right: 2px; color: var(--accent-fg); display: flex; }
  .tile-dot { position: absolute; bottom: 3px; right: 3px; width: 4px; height: 4px; border-radius: var(--radius-sm); background: var(--text-faint); }
  .tile-dl  { position: absolute; top: 3px; left: 3px; width: 4px; height: 4px; border-radius: var(--radius-sm); background: var(--accent-fg); }
  .tile-spinner { position: absolute; top: 2px; right: 2px; }
  .tile-check { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 14px; color: var(--accent-fg); pointer-events: none; }

  .scan-color { background: var(--accent-fg); }
  @supports (color: oklch(from red l c h)) {
    .scan-color { background: oklch(from var(--accent-fg) l max(c, 0.07) calc(h + var(--scan-hue, 0))); }
  }
</style>
