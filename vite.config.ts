import adapterNode from '@sveltejs/adapter-node'
import adapterStatic from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { phosphorWeights } from './phosphor-weights.ts'

const adapter = process.env.MOKU_TARGET === 'node'
  ? adapterNode()
  : adapterStatic({ fallback: 'index.html', pages: 'dist', assets: 'dist' })

export default defineConfig({
  // Inside another Moku checkout, Vite would otherwise find the outer tsconfig.
  tsconfig: './tsconfig.json',
  plugins: [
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
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: ['es2021', 'chrome100', 'safari13'],
    minify: !process.env.TAURI_DEBUG ? 'oxc' : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
})
