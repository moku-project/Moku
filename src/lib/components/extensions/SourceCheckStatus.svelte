<script lang="ts">
  import { CheckCircle, WarningCircle, CircleNotch } from "phosphor-svelte";
  import type { SourceCheck } from "#lib/state/sourceChecks.svelte.ts";
  import { sourceErrorCodeLabel } from "#lib/core/sourceErrors.ts";
  import { timeAgo } from "#lib/core/util.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    check:   SourceCheck | undefined;
    running: boolean;
    onCheck: () => void;
  }

  let { check, running, onCheck }: Props = $props();

  const label = $derived.by(() => {
    if (!check) return "";
    if (!check.problem) return check.ms >= 1000 ? `${(check.ms / 1000).toFixed(1)} s` : `${check.ms} ms`;
    if (check.problem === "TIMEOUT") return t("notices.sourceError.timedOut");
    if (check.problem === "EMPTY") return t("extensions.check.empty");
    return sourceErrorCodeLabel(check.problem);
  });
</script>

{#if running}
  <span class="status"><CircleNotch size={11} weight="bold" class="anim-spin" />{t("extensions.check.checking")}</span>
{:else if check}
  <button class="status" class:bad={!!check.problem}
    title={t("extensions.check.checkedAgo", { time: timeAgo(check.at) })}
    onclick={(e) => { e.stopPropagation(); onCheck(); }}>
    {#if check.problem}<WarningCircle size={11} weight="fill" />{:else}<CheckCircle size={11} weight="fill" class="ok-icon" />{/if}
    {label}
  </button>
{/if}

<style>
  .status { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); color: var(--text-faint); background: none; border: none; padding: 0; cursor: pointer; white-space: nowrap; }
  span.status { cursor: default; }
  button.status:hover { color: var(--text-muted); }
  .status :global(.ok-icon) { color: var(--color-success); }
  .bad, .bad:hover { color: var(--color-error); }
</style>
