<script lang="ts">
  import type { Snippet } from 'svelte'
  import { setGridCell } from '#lib/components/shared/ui/gridCell.ts'

  // selected is left unset where the grid has no selection, so cells aren't announced as unselected.
  interface Props { active: boolean; index: number; cellKey: string; selected?: boolean; children: Snippet }
  let { active, index, cellKey, selected, children }: Props = $props()

  setGridCell({ get active() { return active } })
</script>

<div class="vg-cell" role="gridcell" aria-selected={selected} data-vg-index={index} data-vg-key={cellKey}>
  {@render children()}
</div>

<style>
  .vg-cell { min-width: 0; }
</style>
