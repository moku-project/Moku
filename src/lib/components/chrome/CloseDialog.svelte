<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.ts'
  import { closePrompt, answerClose } from '#lib/state/quit.svelte.ts'
  import Modal from '#lib/components/shared/ui/Modal.svelte'

  let remember = $state(false)
</script>

<Modal onClose={() => (closePrompt.open = false)} system>
  <div
    class="close-dialog"
    role="dialog"
    aria-modal="true"
    aria-label={t('chrome.titleBar.closeDialogLabel')}
    tabindex="-1"
  >
    <div class="close-header">
      <p class="close-title">{t('chrome.titleBar.closeTitle')}</p>
      <p class="close-sub">{t('chrome.titleBar.closeSub')}</p>
    </div>
    <div class="close-actions">
      <button class="close-btn" onclick={() => answerClose('tray', remember)}>
        <span class="close-btn-label">{t('chrome.titleBar.minimizeToTray')}</span>
        <span class="close-btn-desc">{t('chrome.titleBar.minimizeToTrayDesc')}</span>
      </button>
      <button class="close-btn close-btn-danger" onclick={() => answerClose('quit', remember)}>
        <span class="close-btn-label">{t('chrome.titleBar.quit')}</span>
        <span class="close-btn-desc">{t('chrome.titleBar.quitDesc')}</span>
      </button>
    </div>
    <button class="close-remember" onclick={() => remember = !remember}>
      <span class="close-remember-toggle" class:on={remember}><span class="close-remember-thumb"></span></span>
      <span class="close-remember-label">{t('chrome.titleBar.rememberChoice')}</span>
    </button>
  </div>
</Modal>

<style>
  .close-dialog {
    font-family: var(--font-ui);
    background: var(--bg-surface);
    border: 1px solid var(--border-base);
    border-radius: var(--radius-2xl);
    padding: var(--sp-5);
    display: flex; flex-direction: column; gap: var(--sp-3);
    width: 300px;
    box-shadow:
      0 0 0 1px rgba(255,255,255,0.04) inset,
      0 24px 64px rgba(0,0,0,0.7),
      0 8px 24px rgba(0,0,0,0.4);
    animation: cdPop 0.22s cubic-bezier(0.16,1,0.3,1) both;
    outline: none;
  }
  @keyframes cdPop { from { opacity: 0; transform: scale(0.96) translateY(6px) } to { opacity: 1; transform: none } }

  .close-header { display: flex; flex-direction: column; gap: 3px; }
  .close-title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); margin: 0; }
  .close-sub   { font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin: 0; }

  .close-actions { display: flex; flex-direction: column; gap: var(--sp-1); }

  .close-btn {
    display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
    width: 100%; padding: 10px var(--sp-3);
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-dim);
    background: var(--bg-raised);
    cursor: pointer; text-align: left;
    font-family: var(--font-ui);
    transition: background var(--t-base), border-color var(--t-base), transform 80ms ease;
  }
  .close-btn:hover  { background: var(--bg-overlay); border-color: var(--border-strong); }
  .close-btn:active { transform: scale(0.985); }

  .close-btn-danger              { border-color: color-mix(in srgb, var(--color-error) 28%, transparent); }
  .close-btn-danger:hover        { background: var(--color-error-bg); border-color: color-mix(in srgb, var(--color-error) 55%, transparent); }
  .close-btn-danger .close-btn-label { color: var(--color-error); }
  .close-btn-danger .close-btn-desc  { color: color-mix(in srgb, var(--color-error) 50%, var(--text-faint)); }

  .close-btn-label { font-size: var(--text-sm); color: var(--text-secondary); font-weight: var(--weight-medium); line-height: 1.2; }
  .close-btn-desc  { font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); line-height: 1.2; }

  .close-remember {
    display: flex; align-items: center; gap: var(--sp-2);
    width: 100%; padding: var(--sp-3) 0 0;
    border-top: 1px solid var(--border-dim);
    background: none; border-left: none; border-right: none; border-bottom: none;
    cursor: pointer; user-select: none;
    font-family: var(--font-ui);
  }
  .close-remember:hover .close-remember-label { color: var(--text-muted); }

  .close-remember-toggle {
    position: relative; flex-shrink: 0;
    width: 28px; height: 16px;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-strong);
    background: var(--bg-overlay);
    transition: background var(--t-base), border-color var(--t-base);
  }
  .close-remember-toggle.on { background: var(--accent); border-color: var(--accent); }

  .close-remember-thumb {
    position: absolute; top: 1px; left: 1px;
    width: 12px; height: 12px; border-radius: 50%;
    background: var(--text-faint);
    transition: transform var(--t-base), background var(--t-base);
  }
  .close-remember-toggle.on .close-remember-thumb { transform: translateX(12px); background: #fff; }

  .close-remember-label { font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); transition: color var(--t-base); }
</style>
