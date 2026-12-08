<script lang="ts">
  import { onDestroy } from "svelte";
  import { t } from "#lib/i18n/index.svelte.ts";

  // Tells the user Moku is about to close after a reset or an import, unless they close it sooner.
  const { title, body, onDone }: { title: string; body: string; onDone: () => void } = $props();

  let secs = $state(3);
  const tick = setInterval(() => { if (--secs <= 0) finish(); }, 1000);

  function finish() {
    clearInterval(tick);
    onDone();
  }

  onDestroy(() => clearInterval(tick));
</script>

<div class="backdrop">
  <div class="dialog" role="alertdialog" aria-labelledby="exit-countdown-title">
    <p id="exit-countdown-title" class="title">{title}</p>
    <div class="body">
      <p class="text">{body}</p>
      <p class="text">{secs > 0 ? t("common.closingIn", { count: secs }) : t("common.closing")}</p>
    </div>
    <div class="footer">
      <button class="s-btn s-btn-danger" onclick={finish}>{t("common.closeNow")}</button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: var(--z-system);
    display: flex; align-items: center; justify-content: center;
    animation: s-fade-in 0.14s ease both;
  }
  .dialog {
    width: min(400px, calc(100vw - 40px));
    display: flex; flex-direction: column; overflow: hidden;
    background: var(--bg-surface);
    border: 1px solid var(--border-base);
    border-radius: var(--radius-2xl);
    box-shadow: 0 0 0 1px rgba(255,255,255,0.04) inset, 0 24px 80px rgba(0,0,0,0.7), 0 8px 24px rgba(0,0,0,0.4);
    animation: s-scale-in 0.2s cubic-bezier(0.16,1,0.3,1) both;
  }
  .title {
    margin: 0; padding: var(--sp-4) var(--sp-5) var(--sp-3);
    border-bottom: 1px solid var(--border-dim);
    font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: 0.01em;
  }
  .body { padding: var(--sp-4) var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-2); }
  .text {
    margin: 0;
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint);
    letter-spacing: var(--tracking-wide); line-height: var(--leading-snug);
  }
  .footer {
    padding: var(--sp-3) var(--sp-5);
    border-top: 1px solid var(--border-dim);
    display: flex; justify-content: flex-end;
  }
</style>
