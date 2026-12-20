import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { TrackedMedia } from '#lib/server-adapters/tsunagu/trackers.ts'
import { trackerState } from '#lib/state/trackers.svelte.ts'
import { errorMessage } from '#lib/core/util.ts'

class TrackingState {
	media   = $state<TrackedMedia[]>([])
	loading = $state(false)
	error   = $state<string | null>(null)

	#loaded = false

	get allTrackers() { return trackerState.list }
	get loadingAll()  { return this.loading || trackerState.loading }

	async loadAll(force = false): Promise<void> {
		if (this.loading) return
		if (this.#loaded && !force) return
		this.loading = true
		this.error = null
		try {
			const [media] = await Promise.all([
				tsunagu.trackedMedia(),
				trackerState.load(force),
			])
			this.media = media
			this.#loaded = true
		} catch (e) {
			this.error = errorMessage(e)
		} finally {
			this.loading = false
		}
	}
}

export const trackingState = new TrackingState()
