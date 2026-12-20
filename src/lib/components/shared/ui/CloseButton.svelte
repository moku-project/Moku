<script lang="ts">
  import { X } from "phosphor-svelte";
  import { t } from "#lib/i18n/index.svelte.ts";

  let { onclick, label = t("common.close") }: { onclick: () => void; label?: string } = $props();
</script>

<button class="close" aria-label={label} title={label} {onclick}><X size={14} weight="light" /></button>

<style>
  .close {
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    width: 28px; height: 28px; border-radius: var(--radius-sm);
    color: var(--text-faint); background: none; border: none; cursor: pointer;
    transition: color var(--t-base), background var(--t-base);
  }
  .close:hover { color: var(--text-muted); background: var(--bg-raised); }
</style>
