<script lang="ts">
  import Modal from "./Modal.svelte";
  import { askState, reply } from "#lib/state/ask.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
</script>

{#if askState.current}
  {@const q = askState.current}
  {#key q}
    <Modal system onClose={() => reply(null)}>
      <div class="card" role="dialog" aria-modal="true" aria-label={q.title} tabindex="-1">
        <form onsubmit={(e) => { e.preventDefault(); reply(q.value ?? ""); }}>
          <div class="main">
            <p class="title">{q.title}</p>
            {#if q.body}<p class="body">{q.body}</p>{/if}
            {#if q.value !== undefined}
              <input class="field" bind:value={q.value} {@attach (el) => el.select()} />
            {/if}
          </div>
          <div class="actions">
            <button type="button" class="btn cancel" onclick={() => reply(null)}>{t("common.cancel")}</button>
            <button type="submit" class="btn" class:danger={q.value === undefined} class:primary={q.value !== undefined}>{q.action}</button>
          </div>
        </form>
      </div>
    </Modal>
  {/key}
{/if}

<style>
  .card {
    width: 340px; max-width: 90vw; display: flex; flex-direction: column; overflow: hidden;
    background: var(--bg-surface); border: 1px solid var(--border-base); border-radius: var(--radius-lg);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  }
  form   { display: contents; }
  .main  { display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-4); }
  .title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); margin: 0; }
  .body  { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); line-height: 1.4; margin: 0; }
  .field {
    margin-top: var(--sp-1); padding: 7px 10px; outline: none;
    background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md);
    color: var(--text-primary); font-size: var(--text-sm); transition: border-color var(--t-base);
  }
  .field:focus { border-color: var(--border-strong); }
  .actions {
    display: flex; justify-content: flex-end; gap: var(--sp-2);
    padding: var(--sp-3) var(--sp-4); border-top: 1px solid var(--border-dim); background: var(--bg-raised);
  }
  .btn {
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 5px 12px; border-radius: var(--radius-sm); cursor: pointer;
    transition: background var(--t-base), color var(--t-base), border-color var(--t-base), opacity var(--t-base);
  }
  .cancel { border: 1px solid var(--border-dim); background: none; color: var(--text-muted); }
  .cancel:hover { color: var(--text-primary); border-color: var(--border-strong); }
  .danger { border: 1px solid color-mix(in srgb, var(--color-error) 40%, transparent); background: var(--color-error-bg); color: var(--color-error); }
  .danger:hover { background: color-mix(in srgb, var(--color-error) 20%, transparent); border-color: var(--color-error); }
  .primary { border: 1px solid var(--accent); background: var(--accent); color: var(--accent-contrast, #fff); }
  .primary:hover { opacity: 0.88; }
</style>
