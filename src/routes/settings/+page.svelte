<script lang="ts">
  import { goto } from '$app/navigation'
  import { app } from '#lib/state/app.svelte.ts'
  import { onMount } from 'svelte'

  onMount(() => {
    app.setSettingsOpen(true)
    goto('/', { replace: true })
  })
</script>