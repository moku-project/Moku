<script lang="ts">
  import { t, currentLocale, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { uiZoom } from '#lib/core/util.ts'
  let {
    dailyReadCounts,
  }: {
    dailyReadCounts: Record<string, number>
  } = $props()

  const cap = $derived.by(() => {
    const days = Object.values(dailyReadCounts).filter(c => c > 0).sort((a, b) => a - b)
    return Math.max(4, days[Math.floor(0.95 * (days.length - 1))] ?? 0)
  })

  function intensity(count: number): 0 | 1 | 2 | 3 | 4 {
    if (count <= 0) return 0
    return Math.min(4, 1 + Math.floor(3 * Math.log(count) / Math.log(cap))) as 1 | 2 | 3 | 4
  }

  // Hovering a cell moves two long-lived composited layers (the highlight and the tooltip)
  // instead of restyling the cell. In WebKit, a hover filter/transform on the cell itself
  // creates and drops a paint layer each time, which repaints the whole scroll area, and
  // toggling the fixed tooltip's display repaints the whole window.
  let tipEl: HTMLDivElement | null = null
  let hlEl: HTMLDivElement
  let hlFill: HTMLDivElement
  let hlCell: HTMLElement | null = null

  function showTip(e: MouseEvent | FocusEvent, cell: { dateStr: string; count: number }) {
    const target = e.currentTarget as HTMLElement
    if (target === hlCell) return
    highlight(target)
    const rect = target.getBoundingClientRect()
    const label = cell.count === 0
      ? t('home.heatmap.tipNothing', { date: fmtDate(cell.dateStr) })
      : t('home.heatmap.tipCount', { count: cell.count, date: fmtDate(cell.dateStr) })
    if (!tipEl) {
      tipEl = document.createElement('div')
      tipEl.className = 'moku-heatmap-tip'
      document.body.appendChild(tipEl)
    }
    tipEl.textContent = label
    const zoom = uiZoom()
    tipEl.style.transform = `translate(${(rect.left + rect.width / 2) / zoom}px, ${(rect.top - 6) / zoom}px) translate(-50%, -100%)`
    tipEl.style.opacity = '1'
  }

  function hideTip() {
    if (tipEl) tipEl.style.opacity = '0'
    hlCell?.classList.remove('cell-under')
    hlCell = null
    if (hlEl) hlEl.style.opacity = '0'
  }

  function highlight(target: HTMLElement) {
    hlCell?.classList.remove('cell-under')
    hlCell = target
    // The highlight takes the cell's own classes, so it has its colour, opacity and outline.
    hlFill.className = target.className
    const at = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`
    hlEl.style.transform = `${at} scale(1.2)`
    hlEl.style.opacity = '1'
    // Only the cell's colours are hidden, so it doesn't show through the highlight. Hiding the
    // cell itself would take it out of hit testing and fire mouseleave, flickering the hover.
    target.classList.add('cell-under')
    hlEl.animate(
      [{ transform: `${at} scale(1)`, filter: 'brightness(1)' }, { transform: `${at} scale(1.2)`, filter: 'brightness(1.5)' }],
      { duration: 80, easing: 'ease' },
    )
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

    const weeks: { dateStr: string; count: number; isToday: boolean; isFuture: boolean }[][] = []
    for (let wi = numWeeks - 1; wi >= 0; wi--) {
      const week: typeof weeks[0] = []
      for (let di = 0; di < 7; di++) {
        const d = new Date(weekEnd)
        d.setDate(d.getDate() - wi * 7 - (6 - di))
        const dateStr = localDateStr(d)
        week.push({ dateStr, count: dailyReadCounts[dateStr] ?? 0, isToday: dateStr === todayStr, isFuture: d > today })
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
      <div class="cell-hl" bind:this={hlEl} aria-hidden="true"><div bind:this={hlFill}></div></div>
      {#each visibleWeeks as week}
        <div class="week-col">
          {#each week as cell}
            <button
              class="cell intensity-{intensity(cell.count)}"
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
    {#each [0, 1, 2, 3, 4] as lvl}
      <div class="legend-cell intensity-{lvl}"></div>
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
    position: relative;
  }
  .week-col { display: flex; flex-direction: column; gap: 3px; }

  .cell {
    width: var(--cell); height: var(--cell); border-radius: 2px;
    border: none; padding: 0; cursor: pointer;
  }

  .cell:global(.cell-under) { background: transparent; border-color: transparent; outline-color: transparent; }

  .cell-hl {
    position: absolute; left: 0; top: 0; z-index: 1;
    pointer-events: none; opacity: 0;
    filter: brightness(1.5);
    will-change: transform, opacity;
  }

  .intensity-0 { background: var(--bg-subtle);     border: 1px solid var(--border-dim); }
  .intensity-1 { background: var(--accent-muted);  border: 1px solid var(--accent-dim); }
  .intensity-2 { background: var(--accent-dim);    border: 1px solid var(--accent);     opacity: 0.7; }
  .intensity-3 { background: var(--accent);        border: 1px solid var(--accent-bright); opacity: 0.85; }
  .intensity-4 { background: var(--accent-bright); border: 1px solid var(--accent-fg); }

  .cell-today  { outline: 1.5px solid var(--accent-fg); outline-offset: 1px; }
  .cell-future { opacity: 0.2; cursor: default; pointer-events: none; }

  .legend { display: flex; align-items: center; gap: 3px; justify-content: flex-end; flex-shrink: 0; padding-top: 2px; }
  .legend-cell { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; }
  .legend-label { font-family: var(--font-ui); font-size: 9px; color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  :global(.moku-heatmap-tip) {
    position: fixed; left: 0; top: 0;
    opacity: 0; will-change: transform, opacity;
    background: var(--bg-overlay); border: 1px solid var(--border-base);
    border-radius: var(--radius-sm); padding: 4px 8px;
    font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-secondary);
    letter-spacing: var(--tracking-wide); white-space: nowrap; pointer-events: none;
    z-index: var(--z-popover); box-shadow: 0 4px 16px rgba(0,0,0,0.5);
  }
</style>
