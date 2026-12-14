// First-load size of a built web app: the files its entry HTML loads before anything else, compressed with gzip.
// Opt-in: it runs the project's build, which writes build output (for example dist/) into the repository folder.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const kb = bytes => Math.round(gzipSync(bytes).length / 100) / 10   // gzip size in kB, one decimal (1 kB = 1000 bytes, as bundlers report it)

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p) : [p]
  })
}

/** Files the entry HTML loads up front: module scripts, preloaded modules and stylesheets. */
export function firstLoadRefs(html) {
  const refs = new Set()
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = m[0].match(/\bsrc=["']([^"']+)["']/i)?.[1]
    if (src && /\btype=["']module["']/i.test(m[0])) refs.add(src)
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = m[0].match(/\brel=["']([^"']+)["']/i)?.[1]
    const href = m[0].match(/\bhref=["']([^"']+)["']/i)?.[1]
    if (href && (rel === 'modulepreload' || rel === 'stylesheet')) refs.add(href)
  }
  return [...refs].filter(r => !/^https?:\/\//.test(r))
}

/**
 * options: command, args (default `npm run build`), build (false reads an existing build), outDir (default dist),
 * entry (default index.html). Metrics, all gzip kB: firstLoadJsKb, firstLoadCssKb, firstLoadKb, totalJsKb,
 * largestChunkKb, plus counts firstLoadFiles and jsChunks.
 */
export const bundleSize = {
  id: 'bundle-size',
  run({ repo, runChecks }, { command = 'npm', args = ['run', 'build'], build = true, outDir = 'dist', entry = 'index.html' } = {}) {
    if (!runChecks) return { skipped: 'needs --run-checks' }
    if (build) {
      const res = spawnSync(command, args, { cwd: repo.base, encoding: 'utf8', shell: true, timeout: 600000, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CI: 'true', NO_COLOR: '1' } })
      if (res.error || res.status !== 0) return { error: `the build failed (${command} ${args.join(' ')} exited ${res.status}): ${(res.stderr || res.stdout || res.error?.message || '').trim().split('\n').slice(-3).join(' | ')}` }
    }
    const dir = path.join(repo.base, outDir)
    const htmlFile = path.join(dir, entry)
    if (!existsSync(htmlFile)) return { error: `${outDir}/${entry} not found after the build` }

    const sizes = new Map()
    const size = file => { if (!sizes.has(file)) sizes.set(file, kb(readFileSync(file))); return sizes.get(file) }
    const resolve = ref => path.join(dir, ref.replace(/^\.?\//, ''))
    const first = firstLoadRefs(readFileSync(htmlFile, 'utf8')).map(resolve).filter(f => existsSync(f) && statSync(f).isFile())
    const js = first.filter(f => f.endsWith('.js')), css = first.filter(f => f.endsWith('.css'))
    const sum = files => Math.round(files.reduce((s, f) => s + size(f), 0) * 10) / 10

    const all = walk(dir).filter(f => f.endsWith('.js'))
    const allSizes = all.map(f => size(f))
    return {
      metrics: {
        firstLoadFiles: first.length,
        firstLoadJsKb: sum(js),
        firstLoadCssKb: sum(css),
        firstLoadKb: sum(first),
        jsChunks: all.length,
        totalJsKb: Math.round(allSizes.reduce((a, b) => a + b, 0) * 10) / 10,
        largestChunkKb: Math.max(0, ...allSizes)
      },
      evidence: first.map(f => ({ file: path.relative(repo.base, f).replace(/\\/g, '/'), note: `${size(f)} kB gzipped, loaded on first visit` }))
    }
  }
}
