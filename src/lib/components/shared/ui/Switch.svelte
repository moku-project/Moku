<script lang="ts">
  import { CircleNotch } from "phosphor-svelte";

  interface Props {
    checked:   boolean
    onchange:  (checked: boolean) => void
    label:     string
    title?:    string
    disabled?: boolean
    busy?:     boolean
  }
  let { checked, onchange, label, title, disabled = false, busy = false }: Props = $props()
</script>

<button
  type="button"
  class="switch"
  class:on={checked}
  role="switch"
  aria-checked={checked}
  aria-label={label}
  aria-busy={busy || undefined}
  {title}
  disabled={disabled || busy}
  onclick={() => onchange(!checked)}
>
  <span class="thumb">{#if busy}<CircleNotch size={9} weight="bold" class="anim-spin" />{/if}</span>
</button>

<style>
  .switch {
    position: relative;
    flex-shrink: 0;
    width: 32px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: var(--border-strong);
    cursor: pointer;
    transition: background var(--t-base);
  }
  .switch.on { background: var(--accent); }
  .switch:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--edge-focus); }
  .switch:disabled { opacity: 0.45; cursor: default; }
  .switch[aria-busy="true"] { opacity: 1; }

  .thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: #fff;
    color: var(--text-faint);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
    transition: transform var(--t-base);
  }
  .switch.on .thumb { transform: translateX(14px); }
</style>
