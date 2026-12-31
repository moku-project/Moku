<script module lang="ts">
  export type EmptyStateProps = { title: string; hint?: string; actions?: { label: string; onclick: () => void }[] };
</script>

<script lang="ts">
  let { title, hint, actions = [] }: EmptyStateProps = $props();
</script>

<div class="empty-state">
  <p class="empty-title">{title}</p>
  {#if hint}<p class="empty-hint">{hint}</p>{/if}
  {#if actions.length}
    <div class="empty-actions">
      {#each actions as a}
        <button class="empty-cta" onclick={a.onclick}>{a.label}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .empty-state {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--sp-2); padding: var(--sp-8) var(--sp-4); text-align: center;
  }
  .empty-title { margin: 0; font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-muted); }
  .empty-hint {
    margin: 0; max-width: 42ch;
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); color: var(--text-faint);
  }
  .empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sp-2); margin-top: var(--sp-2); }
  .empty-cta {
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 6px 14px; border-radius: var(--radius-full);
    background: var(--bg-raised); border: 1px solid var(--edge-dim);
    color: var(--text-muted); cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base);
  }
  .empty-cta:hover { color: var(--text-primary); border-color: var(--edge-strong); }
</style>
