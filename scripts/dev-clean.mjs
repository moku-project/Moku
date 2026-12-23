#!/usr/bin/env node
// Clears what a dev run leaves behind, for when the window shows code the checkout no longer has.
// Removes this checkout's generated SvelteKit files and Vite's dependency cache, and on Linux the
// webview's HTTP cache. Settings, library and other app data are left alone.
// Stop `pnpm tauri:dev` first: a running server would serve from, and rewrite, what this removes.
import { existsSync, rmSync } from 'node:fs'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const identifier = 'io.github.MokuProject.Moku'

const targets = [join(root, '.svelte-kit'), join(root, 'node_modules', '.vite')]
if (process.platform === 'linux') {
  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')
  targets.push(join(data, identifier, 'WebKitCache'))
}

const busy = await new Promise((resolve) => {
  const socket = createConnection({ host: 'localhost', port: 1420 })
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => resolve(false))
})
if (busy) {
  console.error('Something is still listening on port 1420. Stop every `pnpm tauri:dev` / `pnpm dev` first;')
  console.error('the app window connects to whichever server holds that port, whatever checkout it runs from.')
  process.exit(1)
}

for (const dir of targets) {
  if (!existsSync(dir)) continue
  rmSync(dir, { recursive: true, force: true })
  console.log(`removed ${dir}`)
}
