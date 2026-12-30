<script lang="ts">
  interface Props {
    label:     string
    desc?:     string
    checked:   boolean
    onchange:  (checked: boolean) => void
    aria?:     string
    disabled?: boolean
  }
  let { label, desc, checked, onchange, aria, disabled }: Props = $props()
</script>

<label class="s-row">
  <div class="s-row-info"><span class="s-label">{label}</span>{#if desc}<span class="s-desc">{desc}</span>{/if}</div>
  <button role="switch" aria-checked={checked} aria-label={aria ?? label} class="s-toggle" class:on={checked} {disabled} onclick={() => onchange(!checked)}><span class="s-toggle-thumb"></span></button>
</label>
