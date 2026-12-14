import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { COLLECTORS } from '../src/collectors/index.mjs'
import { firstLoadRefs } from '../src/collectors/bundle.mjs'
import { openRepo } from '../src/lib/repo.mjs'
import { makeRepo } from './helpers.mjs'

const html = `<html><head>
<script type="module" crossorigin src="./assets/index-abc.js"></script>
<link rel="modulepreload" crossorigin href="./assets/react-def.js">
<link rel="stylesheet" crossorigin href="./assets/index-ghi.css">
<link rel="icon" href="./favicon.ico">
<script src="./assets/legacy.js"></script>
<script type="module" src="https://cdn.example.com/x.js"></script>
</head></html>`

test('first-load references: module scripts, preloads and stylesheets only, local files only', () => {
  assert.deepEqual(firstLoadRefs(html), ['./assets/index-abc.js', './assets/react-def.js', './assets/index-ghi.css'])
})

const run = (dir, options, runChecks = true) => COLLECTORS['bundle-size'].run({ repo: openRepo(dir), runChecks }, options)

test('bundle-size is skipped without --run-checks', () => {
  assert.deepEqual(run(makeRepo({ 'a.txt': 'x' }), {}, false), { skipped: 'needs --run-checks' })
})

test('bundle-size measures what the entry HTML loads, not every chunk', () => {
  // Built output is untracked in real repos, so write it after the repo exists.
  const dir = makeRepo({ 'a.txt': 'x' })
  const fs = process.getBuiltinModule('node:fs')
  fs.mkdirSync(`${dir}/dist/assets`, { recursive: true })
  const blob = n => Buffer.from(Array.from({ length: n }, (_, i) => (i * 7919) % 251))   // poorly compressible
  fs.writeFileSync(`${dir}/dist/index.html`, html)
  fs.writeFileSync(`${dir}/dist/assets/index-abc.js`, blob(20000))
  fs.writeFileSync(`${dir}/dist/assets/react-def.js`, blob(30000))
  fs.writeFileSync(`${dir}/dist/assets/index-ghi.css`, blob(5000))
  fs.writeFileSync(`${dir}/dist/assets/route-lazy.js`, blob(50000))
  const gz = n => gzipSync(blob(n)).length / 1000
  const { metrics, evidence } = run(dir, { build: false })
  assert.equal(metrics.firstLoadFiles, 3)
  assert.equal(metrics.jsChunks, 3)
  assert.ok(Math.abs(metrics.firstLoadJsKb - (gz(20000) + gz(30000))) < 0.3, `got ${metrics.firstLoadJsKb}`)
  assert.ok(metrics.totalJsKb > metrics.firstLoadJsKb, 'the lazy route is counted in the total only')
  assert.ok(metrics.largestChunkKb >= gz(50000) - 0.2)
  assert.equal(evidence.length, 3)
})

test('bundle-size reports a missing build instead of guessing', () => {
  assert.match(run(makeRepo({ 'a.txt': 'x' }), { build: false }).error, /dist\/index\.html not found/)
})

test('a failing build is an error, so dependent areas show as not checked', () => {
  const r = run(makeRepo({ 'a.txt': 'x' }), { command: 'node', args: ['-e', '"process.exit(3)"'] })
  assert.match(r.error, /the build failed/)
})
