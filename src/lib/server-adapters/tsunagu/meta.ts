import { gql } from './gql'
import type { AboutServer } from '#lib/server-adapters/types.ts'

export const meta = {
	async about(): Promise<AboutServer> {
		const data = await gql<{ about: AboutServer }>(
			`query About { about { name version buildTime } }`
		)
		return data.about
	},
}
