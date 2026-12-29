import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { TrackedMedia } from '#lib/server-adapters/tsunagu/trackers.ts'
import { trackerState } from '#lib/state/trackers.svelte.ts'
import { errorMessage } from '#lib/core/util.ts'

class TrackingState {
	media   = $state<TrackedMedia[]>([])
	loading = $state(false)
	error   = $state<string | null>(null)

	#loaded = false
	#gen = 0

	get allTrackers() { return trackerState.list }
	get loadingAll()  { return this.loading || trackerState.loading }

	async loadAll(force = false): Promise<void> {
		if (this.loading) return
		if (this.#loaded && !force) return
		const gen = this.#gen
		this.loading = true
		this.error = null
		try {
			const [media] = await Promise.all([
				tsunagu.trackedMedia(),
				trackerState.load(force),
			])
			if (gen !== this.#gen) return
			this.media = media
			this.#loaded = true
		} catch (e) {
			if (gen === this.#gen) this.error = errorMessage(e)
		} finally {
			if (gen === this.#gen) this.loading = false
		}
	}

	reset() {
		this.#gen++
		this.media = []
		this.#loaded = false
		this.loading = false
		this.error = null
	}
}

export const trackingState = new TrackingState()
