<script lang="ts" module>
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'

  export function translatedOptions<T>(options: [T, MessageKey][]): { value: T; label: string }[] {
    return options.map(([value, key]) => ({ value, label: t(key) }))
  }
</script>

<script lang="ts" generics="T">
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { selectPortal } from '#lib/core/ui/selectPortal.ts'

  interface Props {
    value:    T
    options:  { value: T; label: string }[]
    onchange: (value: T) => void
    label?:   string
  }
  let { value, options, onchange, label }: Props = $props()

  const anims = $derived(settingsState.settings.qolAnimations ?? true)
  let open    = $state(false)
  let root    = $state<HTMLDivElement>()
  let trigger = $state<HTMLButtonElement>()
  let menu    = $state<HTMLDivElement>()

  $effect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!root?.contains(target) && !menu?.contains(target)) open = false
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  })

  function pick(v: T) {
    open = false
    onchange(v)
  }
</script>

<div class="s-select" bind:this={root}>
  <button bind:this={trigger} class="s-select-btn" onclick={() => (open = !open)}>
    <span>{label ?? options.find(o => o.value === value)?.label ?? ''}</span>
    <svg class="s-select-caret" class:open width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
  </button>
  {#if open}
    <div bind:this={menu} use:selectPortal={trigger} class="s-select-menu" class:anims>
      {#each options as o}
        <button class="s-select-option" class:active={o.value === value} onclick={() => pick(o.value)}>{o.label}</button>
      {/each}
    </div>
  {/if}
</div>
