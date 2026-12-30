<script lang="ts">
  import { page }        from "$app/state";
  import { goto }        from "$app/navigation";
  import { readerState } from "#lib/state/mangaReader.svelte.ts";
  import { seriesState, resolveMediaId, loadSeries }  from "#lib/state/series.svelte.ts";
  import MediaViewer     from "#lib/components/media/MediaViewer.svelte";
  import { t }           from "#lib/i18n/index.svelte.ts";
  import { errorMessage } from "#lib/core/util.ts";

  const mediaId   = $derived(page.params.mediaId);
  const chapterId = $derived(page.params.chapterId);

  let booted = $state(false);
  let error  = $state<string | null>(null);

  $effect(() => {
    const mId = mediaId;
    const cId = chapterId;
    if (!mId || !cId) { error = "Invalid route params"; return; }

    const alreadyLoaded =
      readerState.activeChapter?.id      === cId &&
      readerState.activeManga?.id        === mId &&
      readerState.activeManga?.contentType != null &&
      readerState.activeChapterList.length > 0;

    if (alreadyLoaded) { booted = true; return; }

    let cancelled = false;

    (async () => {
      try {
        const realId = await resolveMediaId(mId);
        if (cancelled) return;
        if (realId !== mId) {
          goto(`/media/${encodeURIComponent(realId)}/${encodeURIComponent(cId)}`, { replaceState: true });
          return;
        }

        const manga = await loadSeries({ id: realId });
        if (cancelled) return;

        const chapter = seriesState.chaptersFor(realId).find(c => c.id === cId);
        if (!chapter) throw new Error(`Chapter ${cId} not found in chapter list`);

        seriesState.activeManga   = manga;
        readerState.activeChapter = chapter;
        booted = true;
      } catch (e) {
        if (!cancelled) error = errorMessage(e);
      }
    })();

    return () => { cancelled = true; };
  });
</script>

{#if error}
  <div class="error">
    <p>{error}</p>
    <button onclick={() => history.back()}>{t("series.route.goBack")}</button>
  </div>
{:else if booted}
  <MediaViewer />
{:else}
  <div class="spinner" aria-label={t("common.loading")}></div>
{/if}

<style>
  .error {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    background: #000;
    color: #fff;
    font-family: sans-serif;
  }

  .error button {
    padding: 0.5rem 1.25rem;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, #555 60%, transparent);
    background: transparent;
    color: #fff;
    cursor: pointer;
  }

  .spinner {
    position: fixed;
    inset: 0;
    background: #000;
  }
</style>
