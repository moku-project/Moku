// Every phosphor-svelte icon inlines the SVG paths for all six weights, so each one ships ~6 kB
// even though Moku draws most icons in one or two weights. This build-only plugin scans src/ for
// the weights each icon is actually drawn with and strips the other paths from that icon.
//
// It stays conservative: an icon passed around as a value (menu entries, tab lists) keeps every
// weight named anywhere in src/, and a call site whose weight it can't read keeps all six. A
// weight it still misses falls back to a kept one rather than drawing nothing.

import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const ALL = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone'] as const
type Weight = (typeof ALL)[number]
// Fallback order for a weight the scan missed: the app's most common weights first.
const PREFERRED: readonly Weight[] = ['light', 'regular', 'bold', 'fill', 'duotone', 'thin']

const IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*['"]phosphor-svelte['"]/g
const WEIGHT_LITERAL_RE = /['"](thin|light|regular|bold|fill|duotone)['"]/g
const ICON_FILE_RE = /\/phosphor-svelte\/lib\/([A-Za-z0-9]+)\.svelte$/
// One `{#if weight === "x"}` / `{:else if weight === "x"}` branch and its single line of paths.
const BRANCH_RE = /\{(#if|:else if) weight === "([a-z]+)"\}\n([^\n]*)\n(?=\s*\{:else)/g
const ELSE_RE = /\{:else\}\n[^\n]*\n(\s*)\{\/if\}/

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) return sourceFiles(p)
    return /\.(svelte|ts|js)$/.test(ent.name) ? [p] : []
  })
}

/** The attributes of a tag whose name ends just before `start`, up to its closing `>`. */
function tagAttrs(src: string, start: number): string {
  let depth = 0
  let quote: string | null = null
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (quote) {
      if (c === quote) quote = null
    } else if (depth > 0 && (c === '"' || c === "'" || c === '`')) {
      quote = c
    } else if (c === '{') {
      depth++
    } else if (c === '}') {
      depth--
    } else if (c === '>' && depth === 0) {
      return src.slice(start, i)
    }
  }
  return src.slice(start)
}

/** The body of a `{...}` expression whose opening brace sits just before `start`. */
function braceBody(src: string, start: number): string {
  let depth = 1
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i)
  }
  return src.slice(start)
}

/** The weights one `<Icon ...>` tag can draw, or null when they can't be known statically. */
function tagWeights(attrs: string): readonly Weight[] | null {
  if (/\{\s*\.\.\./.test(attrs)) return null
  const literal = attrs.match(/\bweight\s*=\s*["']([a-z]+)["']/)
  if (literal) return [literal[1] as Weight]
  const expr = attrs.match(/\bweight\s*=\s*\{/)
  if (!expr) return /\bweight\b/.test(attrs) ? null : ['regular']
  const body = braceBody(attrs, expr.index! + expr[0].length)
  const found = [...body.matchAll(WEIGHT_LITERAL_RE)].map((m) => m[1] as Weight)
  return found.length ? found : null
}

const IMPORTED_RE = /import\s+(?:type\s+)?([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?\s*from/g
// A component held in a variable: `<item.icon>`, or a capitalised name that isn't imported.
const DYNAMIC_TAG_RE = /<([a-z_$][\w$]*(?:\.[\w$]+)+|[A-Z][\w$]*)(?=[\s/>])/g

function importedNames(src: string): Set<string> {
  const names = new Set<string>()
  for (const m of src.matchAll(IMPORTED_RE)) {
    if (m[1]) names.add(m[1])
    for (const spec of m[2]?.split(',') ?? []) {
      const local = spec.trim().split(/\s+as\s+/).pop()?.trim()
      if (local) names.add(local)
    }
  }
  return names
}

function analyse(srcDir: string): Map<string, Set<Weight>> {
  const used = new Map<string, Set<Weight>>()
  const anywhere = new Set<Weight>(['regular'])
  const asValue = new Set<string>()
  // Weights drawn by tags that render a component from a variable. An icon used as a value can
  // only ever be drawn through one of these, so their weights bound it. null: one is unreadable.
  let dynamic: Set<Weight> | null = new Set()
  const keep = (icon: string, weights: readonly Weight[]) => {
    const set = used.get(icon) ?? new Set<Weight>()
    for (const w of weights) set.add(w)
    used.set(icon, set)
  }

  for (const file of sourceFiles(srcDir)) {
    const src = fs.readFileSync(file, 'utf8')
    for (const m of src.matchAll(WEIGHT_LITERAL_RE)) anywhere.add(m[1] as Weight)

    const imported = importedNames(src)
    for (const tag of src.matchAll(DYNAMIC_TAG_RE)) {
      if (imported.has(tag[1]) || !dynamic) continue
      const weights = tagWeights(tagAttrs(src, tag.index! + tag[0].length))
      if (weights) weights.forEach((w) => dynamic!.add(w))
      else dynamic = null
    }

    for (const imp of src.matchAll(IMPORT_RE)) {
      const rest = src.replace(imp[0], '')
      for (const spec of imp[1].split(',')) {
        const [icon, local = icon] = spec.trim().split(/\s+as\s+/).map((s) => s.trim())
        if (!icon) continue
        keep(icon, [])
        for (const ref of rest.matchAll(new RegExp(`(</|<)?\\b${local}\\b`, 'g'))) {
          if (ref[1] === '</') continue
          if (ref[1] !== '<') {
            asValue.add(icon)
            continue
          }
          keep(icon, tagWeights(tagAttrs(rest, ref.index! + ref[0].length)) ?? ALL)
        }
      }
    }
  }

  const valueWeights = dynamic?.size ? [...dynamic] : [...anywhere]
  for (const icon of asValue) keep(icon, valueWeights)
  return used
}

export function phosphorWeights(srcDir: string): Plugin {
  let used = new Map<string, Set<Weight>>()
  let saved = 0

  return {
    name: 'moku:phosphor-weights',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      used = analyse(srcDir)
      saved = 0
    },
    transform(code, id) {
      const icon = id.match(ICON_FILE_RE)?.[1]
      const weights = icon ? used.get(icon) : undefined
      if (!weights?.size) return

      const fallback = PREFERRED.find((w) => weights.has(w))!
      let fallbackPaths = ''
      const out = code.replace(BRANCH_RE, (branch, kw: string, weight: string, paths: string) => {
        if (weight === fallback) fallbackPaths = paths
        if (weights.has(weight as Weight)) return branch
        saved += paths.length
        // Dropping the branch sends that weight to {:else}, which draws the fallback below.
        return kw === '#if' ? '{#if false}\n' : ''
      })
      if (!fallbackPaths || !ELSE_RE.test(out)) return
      return out.replace(ELSE_RE, (_, indent: string) => `{:else}\n${fallbackPaths}\n${indent}{/if}`)
    },
    buildEnd() {
      if (saved) this.info(`stripped ${Math.round(saved / 1024)} kB of unused icon weights`)
    },
  }
}
