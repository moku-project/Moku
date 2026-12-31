<script lang="ts">
  import { Play, ArrowRight, ArrowLeft, BookOpen, Clock, ListBullets, PushPin, X as XIcon } from 'phosphor-svelte'
  import { goto } from '$app/navigation'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { mediaMode } from '#lib/core/mediaUnits.ts'
  import { timeAgo, shortDate } from '#lib/core/util.ts'
  import { renderMarkdown, externalLinks } from '#lib/core/markdown.ts'
  import Thumbnail from '#lib/components/shared/manga/Thumbnail.svelte'
  import type { Manga } from '#lib/types/index.ts'
  import type { Chapter } from '#lib/types/index.ts'
  import type { ReadSession } from '#lib/types/history.ts'
  import type { ResumeTarget } from '#lib/core/chapterList.ts'

  interface HeroSlot {
    kind: 'continue' | 'pinned' | 'empty'
    entry?: ReadSession
    manga?: Manga
    slotIndex: number
  }

  let {
    resolvedSlots,
    activeIdx = $bindable(),
    heroThumb,
    heroTitle,
    heroManga,
    heroEntry,
    heroResume,
    heroMangaId,
    heroChapters,
    heroUnread,
    loadingHeroChapters,
    heroChaptersFailed,
    resuming,
    onresume,
    onviewseries,
    onopenchapter,
    oncyclenext,
    oncycleprev,
    ongotoslot,
    onopenpicker,
    onretrychapters,
    onunpin,
    onviewall,
  }: {
    resolvedSlots:       HeroSlot[]
    activeIdx:           number
    heroThumb:           string
    heroTitle:           string
    heroManga:           Manga | null | undefined
    heroEntry:           ReadSession | null
    heroResume:          ResumeTarget | null
    heroMangaId:         string | null
    heroChapters:        Chapter[]
    heroUnread:          number
    loadingHeroChapters: boolean
    heroChaptersFailed:  boolean
    resuming:            boolean
    onresume:            () => void
    onviewseries:        () => void
    onopenchapter:       (ch: Chapter) => void
    oncyclenext:         () => void
    oncycleprev:         () => void
    ongotoslot:          (i: number) => void
    onopenpicker:        (i: 1 | 2 | 3) => void
    onretrychapters:     () => void
    onunpin:             (i: 1 | 2 | 3) => void
    onviewall:           () => void
  } = $props()

  const activeSlot  = $derived(resolvedSlots[activeIdx])
  const TOTAL_SLOTS = 4

  let descClipped = $state(false)

  function trackClip(node: HTMLElement) {
    const ro = new ResizeObserver(() => { descClipped = node.scrollHeight > node.clientHeight })
    ro.observe(node)
    return { destroy: () => ro.disconnect() }
  }
</script>

<div class="hero-stage on-dark">
  {#key heroThumb}
    {#if heroThumb}
      <div class="hero-backdrop" style="background-image:url({heroThumb})"></div>
    {:else}
      <div class="hero-backdrop hero-bd-empty"></div>
    {/if}
  {/key}
  <div class="hero-scrim"></div>

  <button
    class="hero-cover-col"
    onclick={onviewseries}
    disabled={activeSlot?.kind === 'empty'}
    aria-label={heroTitle ? t('home.hero.viewTitle', { title: heroTitle }) : t('home.hero.noneSelected')}
  >
    {#if heroThumb}
      <Thumbnail src={heroThumb} alt={heroTitle} class="hero-cover" contentType={heroManga?.contentType} />
      {#if activeSlot?.kind === 'continue'}
        <div class="cover-resume-hint"><BookOpen size={20} weight="light" /></div>
      {/if}
    {:else}
      <div class="hero-cover-empty"><BookOpen size={28} weight="light" /></div>
    {/if}
  </button>

  <div class="hero-details">
    {#if activeSlot?.kind === 'empty'}
      <p class="hero-empty-title">{t('home.hero.emptyTitle')}</p>
      <p class="hero-empty-sub">
        {activeSlot.slotIndex === 0
          ? t('home.hero.emptyFirstSlot')
          : t('home.hero.emptyOtherSlot')}
      </p>
      {#if activeSlot.slotIndex !== 0}
        <button class="hero-cta" onclick={() => onopenpicker(activeSlot.slotIndex as 1 | 2 | 3)}>
          <PushPin size={11} weight="fill" /> {t('home.hero.pinManga')}
        </button>
      {/if}
    {:else}
      <div class="hero-tags">
        {#if activeSlot?.kind === 'continue'}
          <span class="hero-tag hero-tag-reading"><Play size={8} weight="fill" /> {t(`media.${mediaMode(heroManga?.contentType)}.doing`)}</span>
        {:else}
          <span class="hero-tag hero-tag-pinned"><PushPin size={8} weight="fill" /> {t('home.hero.pinned')}</span>
        {/if}
        {#if heroUnread > 0}
          <span class="hero-tag hero-tag-new">{t('home.hero.unread', { count: heroUnread })}</span>
        {/if}
        {#each (heroManga?.genre ?? []).slice(0, 3) as g}
          <button
            class="hero-tag hero-tag-genre"
            onclick={() => goto(`/browse?genre=${encodeURIComponent(g)}`)}
          >{g}</button>
        {/each}
      </div>

      <h2 class="hero-title">{heroTitle}</h2>
      {#if heroManga?.author}<p class="hero-author">{heroManga.author}</p>{/if}

      {#if heroEntry}
        <p class="hero-progress">
          <Clock size={10} weight="light" />
          {heroEntry.endChapterName}
          {#if heroEntry.endPage > 1}<span class="hero-prog-page">{t('home.hero.pageSuffix', { page: heroEntry.endPage })}</span>{/if}
          <span class="hero-prog-time">{timeAgo(heroEntry.endedAt)}</span>
        </p>
      {/if}

      {#if heroManga?.description}
        <div class="hero-desc md" class:clipped={descClipped} use:externalLinks use:trackClip>{@html renderMarkdown(heroManga.description)}</div>
      {/if}

      <div class="hero-actions">
        {#if activeSlot?.kind === 'continue'}
          <button class="hero-cta" onclick={onresume} disabled={resuming}>
            <Play size={11} weight="fill" />{resuming ? t('common.loading') : t('home.hero.resume')}
          </button>
        {:else if heroManga}
          <button class="hero-cta" onclick={onviewseries}>
            <BookOpen size={11} weight="light" /> {t('home.hero.viewManga')}
          </button>
        {/if}
        {#if activeSlot?.slotIndex !== 0}
          {#if activeSlot?.kind === 'pinned'}
            <button class="hero-cta-ghost" onclick={() => onunpin(activeSlot.slotIndex as 1 | 2 | 3)}>
              <XIcon size={10} weight="bold" /> {t('home.hero.unpin')}
            </button>
          {:else}
            <button class="hero-cta-ghost" onclick={() => onopenpicker(activeSlot!.slotIndex as 1 | 2 | 3)}>
              <PushPin size={10} weight="light" /> {t('home.hero.pin')}
            </button>
          {/if}
        {/if}
      </div>
    {/if}

    <div class="hero-nav-row">
      <button class="hero-nav-btn" onclick={oncycleprev} aria-label={t('home.hero.previous')}>
        <ArrowLeft size={12} weight="bold" />
      </button>
      <div class="hero-dots">
        {#each resolvedSlots as slot, i}
          <button
            class="hero-dot"
            class:active={activeIdx === i}
            class:pinned={slot.kind === 'pinned'}
            onclick={() => ongotoslot(i)}
            aria-label={t('home.hero.slot', { slot: i + 1 })}
          ></button>
        {/each}
      </div>
      <button class="hero-nav-btn" onclick={oncyclenext} aria-label={t('common.next')}>
        <ArrowRight size={12} weight="bold" />
      </button>
      <span class="hero-counter">{activeIdx + 1}/{TOTAL_SLOTS}</span>
    </div>
  </div>

  <div class="hero-chapters">
    <div class="hero-chapters-header">
      <ListBullets size={11} weight="bold" /><span>{t('home.hero.upNext')}</span>
    </div>

    {#if activeSlot?.kind === 'empty'}
      <p class="hero-chapters-empty">{t('home.hero.noChaptersToShow')}</p>
    {:else if loadingHeroChapters}
      {#each Array(4) as _}
        <div class="chapter-row-sk">
          <div class="sk sk-num"></div>
          <div class="sk-info">
            <div class="sk sk-name"></div>
            <div class="sk sk-meta"></div>
          </div>
        </div>
      {/each}
    {:else if heroChaptersFailed}
      <p class="hero-chapters-empty">
        {t('home.hero.chaptersFailed')}
        <button class="hero-retry" onclick={onretrychapters}>{t('common.retry')}</button>
      </p>
    {:else if heroChapters.length === 0}
      <p class="hero-chapters-empty">{t('home.hero.noChaptersAvailable')}</p>
    {:else}
      {#each heroChapters as ch (ch.id)}
        {@const isCurrent = heroResume?.chapter.id === ch.id}
        <button
          class="chapter-row"
          class:chapter-row-current={isCurrent}
          class:chapter-row-read={ch.read && !isCurrent}
          onclick={() => onopenchapter(ch)}
        >
          <span class="ch-num">{ch.chapterNumber < 0 ? '–' : t('home.hero.chapterNumber', { number: ch.chapterNumber % 1 === 0 ? Math.floor(ch.chapterNumber) : ch.chapterNumber })}</span>
          <div class="ch-info">
            <span class="ch-name">{ch.name}</span>
            {#if isCurrent && (heroResume?.resumePage ?? 0) > 1}
              <span class="ch-meta">{t('home.hero.pageInProgress', { page: heroResume!.resumePage! })}</span>
            {:else if ch.read}
              <span class="ch-meta ch-read">{t('home.hero.read')}</span>
            {:else if shortDate(ch.uploadDate)}
              <span class="ch-meta">{shortDate(ch.uploadDate)}</span>
            {/if}
          </div>
          {#if isCurrent}<Play size={10} weight="fill" class="ch-play-icon" />{/if}
        </button>
      {/each}
      {#if heroManga}
        <button class="ch-view-all" onclick={onviewall}>
          {t('home.hero.allChapters')} <ArrowRight size={9} weight="bold" />
        </button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .hero-stage {
    position: relative;
    display: flex;
    align-items: stretch;
    height: 374px;
    overflow: hidden;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--border-dim);
  }

  .hero-backdrop {
    position: absolute;
    inset: -14px;
    background-size: cover;
    background-position: center 25%;
    filter: blur(22px) saturate(2.4) brightness(0.4);
    transform: scale(1.07);
    pointer-events: none;
    z-index: 0;
    /* Own layer, so the blur is drawn once instead of on every repaint above it. */
    will-change: transform;
    animation: backdropIn 0.5s ease backwards;
  }
  .hero-bd-empty { background: var(--bg-void); filter: none; }

  .hero-scrim {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background: linear-gradient(110deg, rgba(0,0,0,0.0) 0%, rgba(0,0,0,0.6) 100%);
  }

  .hero-cover-col {
    position: relative;
    z-index: 2;
    flex-shrink: 0;
    width: 256px;
    height: 374px;
    overflow: hidden;
    cursor: pointer;
    background: var(--bg-raised);
    padding: 0;
    border: none;
    border-right: 1px solid rgba(255,255,255,0.07);
  }
  .hero-cover-col:hover :global(.hero-cover) { filter: brightness(1.1) saturate(1.05); }
  .hero-cover-col:hover .cover-resume-hint { opacity: 1; }
  /* One layer throughout, so the hover filter doesn't add and drop one. */
  :where(.hero-cover-col) :global(.hero-cover) { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter var(--t-slow); will-change: filter; }
  .hero-cover-empty {
    width: 100%; height: 100%;
    display: flex; align-items: center; justify-content: center;
    background: var(--bg-overlay); color: var(--text-faint);
  }
  .cover-resume-hint {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    color: #fff; background: rgba(0,0,0,0.38);
    opacity: 0; transition: opacity var(--t-slow); pointer-events: none;
  }

  .hero-details {
    position: relative; z-index: 2;
    flex: 1; min-width: 0;
    padding: var(--sp-5) var(--sp-5) var(--sp-4);
    display: flex; flex-direction: column; gap: var(--sp-2);
    overflow: hidden;
    border-right: 1px solid rgba(255,255,255,0.05);
  }

  .hero-tags { display: flex; flex-wrap: wrap; gap: 5px; flex-shrink: 0; }
  .hero-tag {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: var(--font-ui); font-size: 9px;
    letter-spacing: var(--tracking-wide); text-transform: uppercase;
    padding: 3px 8px; border-radius: var(--radius-sm);
    background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.6);
    border: 1px solid rgba(255,255,255,0.078);
  }
  .hero-tag-reading { background: var(--accent-muted); color: var(--accent-fg); border-color: var(--edge-accent-dim); }
  .hero-tag-pinned  { background: color-mix(in srgb, var(--color-info) 18%, transparent); color: var(--color-info); border-color: color-mix(in srgb, var(--color-info) 17%, transparent); }
  .hero-tag-new     { background: color-mix(in srgb, var(--accent) 15%, transparent); color: var(--accent-fg); border-color: color-mix(in srgb, var(--accent) 15%, transparent); }
  .hero-tag-genre   { cursor: pointer; transition: background 0.15s, color 0.15s; }
  .hero-tag-genre:hover { background: rgba(255,255,255,0.18); color: rgba(255,255,255,0.9); }

  .hero-title {
    font-size: var(--text-xl); font-weight: var(--weight-semibold);
    color: #fff; line-height: var(--leading-tight); margin: 0; flex-shrink: 0;
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    text-shadow: 0 2px 12px rgba(0,0,0,0.55); letter-spacing: -0.01em;
  }
  .hero-author {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: rgba(255,255,255,0.45); letter-spacing: var(--tracking-wide); flex-shrink: 0;
  }
  .hero-progress {
    display: flex; align-items: center; gap: 5px; flex-shrink: 0;
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: rgba(255,255,255,0.55); letter-spacing: var(--tracking-wide);
  }
  .hero-prog-page { color: rgba(255,255,255,0.35); }
  .hero-prog-time { margin-left: auto; color: rgba(255,255,255,0.3); }
  .hero-desc {
    font-size: var(--text-xs); color: rgba(255,255,255,0.38); line-height: 1.6;
    flex: 0 1 auto; min-height: 0; overflow: hidden;
  }
  .hero-desc.clipped { mask-image: linear-gradient(to bottom, #000 calc(100% - 1.6em), transparent); }
  .hero-empty-title { font-size: var(--text-base); font-weight: var(--weight-medium); color: rgba(255,255,255,0.48); flex-shrink: 0; }
  .hero-empty-sub {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: rgba(255,255,255,0.26); letter-spacing: var(--tracking-wide); line-height: var(--leading-snug);
  }

  .hero-actions { display: flex; gap: var(--sp-2); flex-shrink: 0; flex-wrap: wrap; margin-top: var(--sp-1); }
  .hero-cta {
    display: inline-flex; align-items: center; gap: 6px;
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 7px 18px; border-radius: var(--radius-md);
    background: var(--accent-muted); border: 1px solid var(--edge-accent-dim); color: var(--accent-fg);
    cursor: pointer; transition: filter var(--t-base); white-space: nowrap;
  }
  .hero-cta:hover:not(:disabled) { filter: brightness(1.18); }
  .hero-cta:disabled { opacity: 0.5; cursor: default; }
  .hero-cta-ghost {
    display: inline-flex; align-items: center; gap: 6px;
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 7px 14px; border-radius: var(--radius-md);
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.066);
    color: rgba(255,255,255,0.48); cursor: pointer;
    transition: background var(--t-base), color var(--t-base); white-space: nowrap;
  }
  .hero-cta-ghost:hover { background: rgba(255,255,255,0.12); color: rgba(255,255,255,0.82); }

  .hero-nav-row {
    display: flex; align-items: center; gap: var(--sp-2);
    flex-shrink: 0; margin-top: auto; padding-top: var(--sp-3);
    border-top: 1px solid rgba(255,255,255,0.07);
  }
  .hero-nav-btn {
    display: flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; border-radius: 50%;
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.066);
    color: rgba(255,255,255,0.55); cursor: pointer; flex-shrink: 0;
    transition: background var(--t-base), color var(--t-base);
  }
  .hero-nav-btn:hover { background: rgba(255,255,255,0.18); color: #fff; }
  .hero-dots { display: flex; gap: 5px; align-items: center; }
  .hero-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: rgba(255,255,255,0.2); border: none; cursor: pointer; padding: 0;
    transition: background var(--t-base), transform var(--t-base), width var(--t-base);
  }
  .hero-dot:hover { background: rgba(255,255,255,0.48); }
  .hero-dot.active { background: #fff; width: 14px; border-radius: 3px; }
  .hero-dot.pinned { background: color-mix(in srgb, var(--color-info) 50%, transparent); }
  .hero-dot.pinned.active { background: var(--color-info); }
  .hero-counter {
    font-family: var(--font-ui); font-size: 10px;
    color: rgba(255,255,255,0.28); letter-spacing: var(--tracking-wide); margin-left: auto;
  }

  .hero-chapters {
    position: relative; z-index: 2;
    width: clamp(180px, 30%, 232px); flex-shrink: 0;
    display: flex; flex-direction: column;
    padding: var(--sp-4) var(--sp-3); gap: 1px; overflow: hidden;
  }
  .hero-chapters-header {
    display: flex; align-items: center; gap: var(--sp-2);
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: rgba(255,255,255,0.35); letter-spacing: var(--tracking-wider); text-transform: uppercase;
    padding-bottom: var(--sp-2); margin-bottom: var(--sp-1);
    border-bottom: 1px solid rgba(255,255,255,0.07); flex-shrink: 0;
  }
  .hero-chapters-empty {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: rgba(255,255,255,0.22); letter-spacing: var(--tracking-wide); padding: var(--sp-3) 0;
  }
  .hero-retry {
    margin-left: var(--sp-2); color: rgba(255,255,255,0.6);
    text-decoration: underline; text-underline-offset: 2px;
  }
  .hero-retry:hover { color: rgba(255,255,255,0.9); }

  .chapter-row {
    display: flex; align-items: center; gap: var(--sp-2); width: 100%;
    padding: 7px var(--sp-2); border-radius: var(--radius-sm);
    background: none; border: none; text-align: left; cursor: pointer;
    transition: background var(--t-fast);
  }
  .chapter-row:hover { background: rgba(255,255,255,0.07); }
  .chapter-row-current { background: rgba(255,255,255,0.1) !important; }

  .ch-num {
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: rgba(255,255,255,0.32); letter-spacing: var(--tracking-wide); flex-shrink: 0; min-width: 36px;
  }
  .chapter-row-current .ch-num { color: var(--accent-fg); }
  .ch-info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; min-width: 0; }
  .ch-name { font-size: var(--text-xs); color: rgba(255,255,255,0.72); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chapter-row-read .ch-name { color: rgba(255,255,255,0.32); }
  .chapter-row-current .ch-name { color: #fff; font-weight: var(--weight-medium); }
  .ch-meta { font-family: var(--font-ui); font-size: 9px; color: rgba(255,255,255,0.26); letter-spacing: var(--tracking-wide); }
  .ch-read { color: rgba(255,255,255,0.18); }
  :where(.chapter-row) :global(.ch-play-icon) { color: var(--accent-fg); flex-shrink: 0; }

  .chapter-row-sk { display: flex; gap: var(--sp-2); padding: 7px var(--sp-2); align-items: center; }
  .sk-info { flex: 1; display: flex; flex-direction: column; gap: 4px; }
  .sk { background: rgba(255,255,255,0.06); border-radius: var(--radius-sm); animation: pulse 1.6s ease-in-out infinite; }
  .sk-num { width: 32px; height: 10px; flex-shrink: 0; }
  .sk-name { height: 11px; width: 85%; }
  .sk-meta { height: 9px; width: 50%; }

  .ch-view-all {
    display: flex; align-items: center; gap: 4px; margin-top: auto;
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: rgba(255,255,255,0.28); letter-spacing: var(--tracking-wide);
    background: none; border: none; cursor: pointer;
    padding: var(--sp-2) var(--sp-2) 0; transition: color var(--t-base);
  }
  .ch-view-all:hover { color: var(--accent-fg); }

  @keyframes backdropIn { from { opacity: 0 } to { opacity: 1 } }
  @keyframes pulse { 0%, 100% { opacity: 0.4 } 50% { opacity: 0.7 } }
</style>
