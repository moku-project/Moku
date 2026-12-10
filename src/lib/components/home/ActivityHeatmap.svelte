<script lang="ts">
  import { t, currentLocale, type MessageKey } from '#lib/i18n/index.svelte.ts'
  let {
    dailyReadCounts,
  }: {
    dailyReadCounts: Record<string, number>
  } = $props()

  const OUTLIER_K = 3
  /** Absolute floor for outlier detection — only truly extreme days (e.g. library imports) count. */
  const OUTLIER_ABSOLUTE_MIN = 300

  function percentile(sorted: number[], p: number): number {
    const n = sorted.length
    if (n === 0) return 0
    if (n === 1) return sorted[0]
    const rank = p * (n - 1)
    const lower = Math.floor(rank)
    const upper = Math.min(lower + 1, n - 1)
    const frac = rank - lower
    return sorted[lower] + (sorted[upper] - sorted[lower]) * frac
  }

  function computeStats(counts: number[]) {
    if (counts.length === 0) return null
    const sorted = [...counts].sort((a, b) => a - b)
    const median = percentile(sorted, 0.5)
    const q1 = percentile(sorted, 0.25)
    const q3 = percentile(sorted, 0.75)
    const iqr = q3 - q1
    const outlierThreshold = Math.max(OUTLIER_ABSOLUTE_MIN, median + OUTLIER_K * iqr)
    return { median, q1, q3, iqr, outlierThreshold }
  }

  const nonZeroCounts = $derived(Object.values(dailyReadCounts).filter((c): c is number => c > 0))
  const stats = $derived(computeStats(nonZeroCounts))

  /** Highest count among non-outlier days; tops out the normal intensity scale. */
  const normalMax = $derived((() => {
    if (!stats) return 1
    const { outlierThreshold } = stats
    let max = 1
    for (const c of nonZeroCounts) {
      if (c <= outlierThreshold && c > max) max = c
    }
    return max
  })())

  /** Chapter-count boundaries where each intensity level kicks in, for the legend tooltip. */
  const levelBoundaries = $derived((() => {
    if (!stats || normalMax <= 1) return [0, 1, 2, 3, 4, 5, 6]
    const n = normalMax
    const b2 = Math.ceil(n ** (1 / 5))
    const b3 = Math.ceil(n ** (2 / 5))
    const b4 = Math.ceil(n ** (3 / 5))
    const b5 = Math.ceil(n ** (4 / 5))
    return [0, 1, Math.max(2, b2), Math.max(3, b3), Math.max(4, b4), Math.max(5, b5), n]
  })())

  type IntensityLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6
  interface CellIntensity { level: IntensityLevel; outlier: boolean }

  function intensity(count: number): CellIntensity {
    if (count === 0) return { level: 0, outlier: false }
    if (!stats) return { level: 1, outlier: false }
    if (count > stats.outlierThreshold) return { level: 6, outlier: true }
    if (normalMax <= 1) return { level: 1, outlier: false }
    const level = 1 + Math.floor(5 * Math.log(count) / Math.log(normalMax))
    return { level: Math.min(6, Math.max(1, level)) as IntensityLevel, outlier: false }
  }

  let tipEl: HTMLDivElement | null = null

  function showTip(e: MouseEvent | FocusEvent, cell: { dateStr: string; count: number; outlier: boolean }) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const base = cell.count === 0
      ? t('home.heatmap.tipNothing', { date: fmtDate(cell.dateStr) })
      : t('home.heatmap.tipCount', { count: cell.count, date: fmtDate(cell.dateStr) })
    const label = cell.outlier ? `${base} — ${t('home.heatmap.tipOutlier')}` : base
    if (!tipEl) {
      tipEl = document.createElement('div')
      tipEl.className = 'moku-heatmap-tip'
      document.body.appendChild(tipEl)
    }
    tipEl.textContent = label
    const zoom = parseFloat(document.documentElement.style.zoom) || 1
    tipEl.style.left = `${(rect.left + rect.width / 2) / zoom}px`
    tipEl.style.top  = `${(rect.top - 6) / zoom}px`
    tipEl.style.display = 'block'
  }

  function hideTip() {
    if (tipEl) tipEl.style.display = 'none'
  }

  function showLegendTip(e: MouseEvent | FocusEvent, lvl: number) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const bounds = levelBoundaries
    const lo = bounds[lvl]
    const hi = lvl === 6 ? Infinity : bounds[lvl + 1]
    const label =
      lvl === 0
        ? t('home.heatmap.legendNone')
        : hi === Infinity
          ? t('home.heatmap.legendOutlier', { min: lo })
          : t('home.heatmap.legendRange', { min: lo, max: hi })
    if (!tipEl) {
      tipEl = document.createElement('div')
      tipEl.className = 'moku-heatmap-tip'
      document.body.appendChild(tipEl)
    }
    tipEl.textContent = label
    const zoom = parseFloat(document.documentElement.style.zoom) || 1
    tipEl.style.left = `${(rect.left + rect.width / 2) / zoom}px`
    tipEl.style.top  = `${(rect.top - 6) / zoom}px`
    tipEl.style.display = 'block'
  }

  $effect(() => () => { tipEl?.remove(); tipEl = null })

  function fmtDate(d: string): string {
    return new Date(d + 'T00:00:00').toLocaleDateString(currentLocale(), { month: 'short', day: 'numeric' })
  }

  function localDateStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  let wrapEl: HTMLElement
  let cellSize = $state(12)
  let numWeeks = $state(26)

  const GAP        = 3
  const DAY_GUTTER = 28
  const LEGEND_H   = 20
  const MONTH_H    = 14
  const ROWS       = 7

  $effect(() => {
    if (!wrapEl) return
    const obs = new ResizeObserver(() => {
      const h  = wrapEl.clientHeight
      const w  = wrapEl.clientWidth
      const cs = Math.max(11, Math.min(17, Math.floor((h - LEGEND_H - MONTH_H - 2 * GAP - (ROWS - 1) * GAP) / ROWS)))
      cellSize = cs
      numWeeks = Math.max(4, Math.floor((w - DAY_GUTTER - GAP * 3) / (cs + GAP)))
    })
    obs.observe(wrapEl)
    return () => obs.disconnect()
  })

  const visibleWeeks = $derived((() => {
    const today    = new Date()
    today.setHours(0, 0, 0, 0)
    const todayStr = localDateStr(today)
    const endDow   = today.getDay()
    const weekEnd  = new Date(today)
    weekEnd.setDate(weekEnd.getDate() + (6 - endDow))

    const weeks: { dateStr: string; count: number; level: IntensityLevel; outlier: boolean; isToday: boolean; isFuture: boolean }[][] = []
    for (let wi = numWeeks - 1; wi >= 0; wi--) {
      const week: typeof weeks[0] = []
      for (let di = 0; di < 7; di++) {
        const d = new Date(weekEnd)
        d.setDate(d.getDate() - wi * 7 - (6 - di))
        const dateStr = localDateStr(d)
        const count = dailyReadCounts[dateStr] ?? 0
        const { level, outlier } = intensity(count)
        week.push({ dateStr, count, level, outlier, isToday: dateStr === todayStr, isFuture: d > today })
      }
      weeks.push(week)
    }
    return weeks
  })())

  const monthLabels = $derived((() => {
    const labels: { label: string; colIndex: number }[] = []
    let lastMonth = -1
    visibleWeeks.forEach((week, ci) => {
      const first = week[0]
      if (!first) return
      const m = new Date(first.dateStr + 'T00:00:00').getMonth()
      if (m !== lastMonth) {
        labels.push({ label: new Date(first.dateStr + 'T00:00:00').toLocaleDateString(currentLocale(), { month: 'short' }), colIndex: ci })
        lastMonth = m
      }
    })
    return labels
  })())

  const DAY_LABELS: (MessageKey | null)[] = ['home.heatmap.daySun', null, 'home.heatmap.dayTue', null, 'home.heatmap.dayThu', null, 'home.heatmap.daySat']
</script>

<div class="heatmap-wrap" bind:this={wrapEl} style="--cell:{cellSize}px; --cols:{numWeeks};">
  <div class="month-row">
    <div class="day-gutter"></div>
    <div class="month-cells">
      {#each visibleWeeks as _week, ci}
        {@const lbl = monthLabels.find(l => l.colIndex === ci)}
        <div class="month-label">{lbl?.label ?? ''}</div>
      {/each}
    </div>
  </div>

  <div class="grid-row">
    <div class="day-labels">
      {#each DAY_LABELS as d}
        <span class="day-label">{d ? t(d) : ''}</span>
      {/each}
    </div>
    <div class="cell-grid">
      {#each visibleWeeks as week}
        <div class="week-col">
          {#each week as cell}
            <button
              class="cell intensity-{cell.level}"
              class:cell-outlier={cell.outlier}
              class:cell-today={cell.isToday}
              class:cell-future={cell.isFuture}
              onmouseover={(e) => showTip(e, cell)}
              onmouseleave={hideTip}
              onfocus={(e) => showTip(e, cell)}
              onblur={hideTip}
              aria-label={t('home.heatmap.cellLabel', { count: cell.count, date: cell.dateStr })}
            ></button>
          {/each}
        </div>
      {/each}
    </div>
  </div>

  <div class="legend">
    <span class="legend-label">{t('home.heatmap.less')}</span>
    {#each [0, 1, 2, 3, 4, 5, 6] as lvl}
      <div
        class="legend-cell intensity-{lvl}"
        role="button"
        tabindex="0"
        aria-label={t('home.heatmap.legendLabel', { level: lvl })}
        onmouseover={(e) => showLegendTip(e, lvl)}
        onmouseleave={hideTip}
        onfocus={(e) => showLegendTip(e, lvl)}
        onblur={hideTip}
      ></div>
    {/each}
    <span class="legend-label">{t('home.heatmap.more')}</span>
  </div>
</div>


<style>
  .heatmap-wrap {
    display: flex; flex-direction: column; justify-content: center;
    gap: 4px; width: 100%; height: 100%;
    min-width: 0; min-height: 0; overflow: hidden; box-sizing: border-box;
  }

  .month-row { display: flex; gap: 4px; flex-shrink: 0; }
  .day-gutter { width: 28px; flex-shrink: 0; }
  .month-cells {
    display: grid; grid-template-columns: repeat(var(--cols), var(--cell));
    gap: 3px; overflow: hidden;
  }
  .month-label {
    font-family: var(--font-ui); font-size: 9px; color: var(--text-faint);
    letter-spacing: var(--tracking-wide); padding-left: 1px; white-space: nowrap; overflow: hidden;
  }

  .grid-row { display: flex; gap: 4px; align-items: flex-start; flex-shrink: 0; }
  .day-labels { display: flex; flex-direction: column; gap: 3px; flex-shrink: 0; width: 28px; }
  .day-label {
    font-family: var(--font-ui); font-size: 8px; color: var(--text-faint);
    letter-spacing: var(--tracking-wide); height: var(--cell); line-height: var(--cell); text-align: right;
  }

  .cell-grid {
    display: grid; grid-template-columns: repeat(var(--cols), var(--cell));
    gap: 3px; overflow: visible; padding: 4px; margin: -4px;
  }
  .week-col { display: flex; flex-direction: column; gap: 3px; }

  .cell {
    width: var(--cell); height: var(--cell); border-radius: 2px;
    border: none; padding: 0; cursor: pointer;
    transition: filter var(--t-fast), transform var(--t-fast);
  }
  .cell:hover:not(.cell-future) { filter: brightness(1.5); transform: scale(1.2); z-index: 1; position: relative; }

  .intensity-0 { background: var(--bg-subtle);     border: 1px solid var(--border-dim); }
  .intensity-1 { background: var(--accent-muted);  border: 1px solid var(--accent-dim); }
  .intensity-2 { background: var(--accent-dim);    border: 1px solid var(--accent);     opacity: 0.7; }
  .intensity-3 { background: var(--accent);        border: 1px solid var(--accent-bright); opacity: 0.85; }
  .intensity-4 { background: var(--accent-bright); border: 1px solid var(--accent-fg); }
  .intensity-5 { background: var(--accent-fg);     border: 1px solid var(--text-primary); opacity: 0.9; }
  .intensity-6 { background: var(--text-primary);  border: 1px solid var(--text-primary); }

  .cell-outlier {
    background: var(--accent-fg);
    border: 1px solid var(--accent-bright);
    background-image: repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.25) 2px, rgba(0,0,0,0.25) 4px);
  }

  .cell-today  { outline: 1.5px solid var(--accent-fg); outline-offset: 1px; }
  .cell-future { opacity: 0.2; cursor: default; pointer-events: none; }

  .legend { display: flex; align-items: center; gap: 3px; justify-content: flex-end; flex-shrink: 0; padding-top: 2px; }
  .legend-cell { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; }
  .legend-label { font-family: var(--font-ui); font-size: 9px; color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  :global(.moku-heatmap-tip) {
    position: fixed; transform: translate(-50%, -100%);
    background: var(--bg-overlay); border: 1px solid var(--border-base);
    border-radius: var(--radius-sm); padding: 4px 8px;
    font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-secondary);
    letter-spacing: var(--tracking-wide); white-space: nowrap; pointer-events: none;
    z-index: var(--z-popover); box-shadow: 0 4px 16px rgba(0,0,0,0.5);
    display: none;
  }
</style>
