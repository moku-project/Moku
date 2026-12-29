import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import type { ServerSetting, UpdateSettingResult } from '#lib/server-adapters/types.ts'

// The server's settings, shared by every settings section so a change in one shows in the others.
class ServerSettingsState {
  list = $state<ServerSetting[]>([])
  #pending: Promise<ServerSetting[]> | null = null
  #server = 0

  // Fetches the list again; sections opening together share one request.
  load(): Promise<ServerSetting[]> {
    const server = this.#server
    this.#pending ??= tsunagu.serverSettings()
      .then(list => {
        if (server === this.#server) this.list = list
        return list
      })
      .finally(() => { if (server === this.#server) this.#pending = null })
    return this.#pending
  }

  value(key: string): string | undefined {
    return this.list.find(s => s.key === key)?.value
  }

  async update(key: string, value: string): Promise<UpdateSettingResult> {
    const res = await tsunagu.updateServerSetting(key, value)
    this.list = this.list.map(s => s.key === key ? res.setting : s)
    return res
  }

  resetForServer() {
    this.#server++
    this.#pending = null
    this.list = []
  }
}

export const serverSettingsState = new ServerSettingsState()
