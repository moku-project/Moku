import adapterNode from '@sveltejs/adapter-node'
import adapterStatic from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { phosphorWeights } from './phosphor-weights.ts'

// A hot swap re-runs a module beside its old copy and splits its state, so scripts reload instead.
function reloadOnScriptChange(): Plugin {
  return {
    name: 'moku:reload-on-script-change',
    apply: 'serve',
    enforce: 'pre',
    hotUpdate({ file, modules }) {
      if (this.environment.name !== 'client' || !modules.length) return
      if (!/\.[cm]?[jt]s$/.test(file) || /[/\\]node_modules[/\\]/.test(file)) return
      this.environment.hot.send({ type: 'full-reload', path: '*' })
      return []
    },
  }
}

const root = fileURLToPath(new URL('.', import.meta.url)).replace(/[/\\]$/, '')

const adapter = process.env.MOKU_TARGET === 'node'
  ? adapterNode()
  : adapterStatic({ fallback: 'index.html', pages: 'dist', assets: 'dist' })

export default defineConfig({
  // Inside another Moku checkout, Vite would otherwise find the outer tsconfig.
  tsconfig: './tsconfig.json',
  plugins: [
    reloadOnScriptChange(),
    phosphorWeights(fileURLToPath(new URL('./src', import.meta.url))),
    sveltekit({
      adapter,
      compilerOptions: {
        runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
      },
    }),
  ],
  clearScreen: false,
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // packaging/ can hold a whole makepkg build tree; matched from this root only.
      ignored: [
        '**/src-tauri/**',
        (file: string) => file.startsWith(root) && /^[/\\]packaging([/\\]|$)/.test(file.slice(root.length)),
      ],
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: ['es2021', 'chrome100', 'safari13'],
    minify: !process.env.TAURI_DEBUG ? 'oxc' : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
})
