<script lang="ts">
  import Switch from '#lib/components/shared/ui/Switch.svelte'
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
  <Switch {checked} label={aria ?? label} {disabled} {onchange} />
</label>
