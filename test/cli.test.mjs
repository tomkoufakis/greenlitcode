import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { scorecardFor } from '../src/run.mjs'
import { planJudging } from '../src/judge/judge.mjs'
import { makeRepo } from './helpers.mjs'

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs')
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' })

test('repo --answers measures, judges and writes one final report', () => {
  const dir = makeRepo({ 'package.json': '{}', 'src/App.tsx': "const x = supabase.from('t')\nexport default x\n", 'README.md': '# app\n' })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  const plan = planJudging(card, { repoPath: dir })
  const arch = plan.find(p => p.area.id === 'architecture')
  const id = arch.bundle.items.find(i => i.file === 'src/App.tsx').id
  const answer = { grade: 'C', confidence: 'medium', rationale: 'Direct database call.', missing_evidence: ['tests'], findings: [
    { claim: 'a', evidence_id: id, quote: "supabase.from('t')" }, { claim: 'b', evidence_id: id, quote: 'export default x' }] }
  const answers = path.join(mkdtempSync(path.join(os.tmpdir(), 'sc-ans-')), 'answers.json')
  writeFileSync(answers, JSON.stringify({ architecture: [answer] }))
  const out = mkdtempSync(path.join(os.tmpdir(), 'sc-out-'))

  const r = run('repo', '--path', dir, '--profile', 'node-react', '--answers', answers, '--out', out)
  assert.equal(r.status, 0, r.stderr)
  const files = readdirSync(out)
  assert.equal(files.filter(f => f.endsWith('.REPORT-CARD.md')).length, 1, 'one report, not a plain and a judged copy')
  const md = readFileSync(path.join(out, files.find(f => f.endsWith('.REPORT-CARD.md'))), 'utf8')
  assert.match(md, /Architecture \| C \(judged\)/)
  assert.match(md, /one run, C, so no consistency check/, 'one recorded answer means one run, not three copies')
})

test('a scorecard cannot make a report be written outside --out', () => {
  const dir = makeRepo({ 'package.json': '{}', 'src/App.tsx': 'x\n' })
  const base = mkdtempSync(path.join(os.tmpdir(), 'sc-names-'))
  const good = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  const save = (name, meta) => {
    const file = path.join(base, name)
    writeFileSync(file, JSON.stringify({ ...good, meta: { ...good.meta, ...meta } }))
    return file
  }
  const ok = save('ok.json', {})
  const answers = path.join(base, 'answers.json')
  writeFileSync(answers, '{}')
  const out = path.join(base, 'out')
  const before = readdirSync(base).length
  for (const [n, meta] of [{ repo: '../escaped' }, { repo: '..\\escaped' }, { date: 'x/../../escaped' }].entries()) {
    const bad = save('bad.json', meta)
    for (const args of [['judge', '--scorecard', bad, '--path', dir, '--answers', answers], ['compare', '--before', ok, '--after', bad], ['compare', '--before', bad, '--after', ok]]) {
      const r = run(...args, '--out', out)
      assert.equal(r.status, 2, `case ${n}: ${args[0]}`)
      assert.match(r.stderr, /Scorecard (repository name|date) .* is not valid/)
    }
  }
  assert.equal(readdirSync(base).length, before + 1, 'only bad.json was added')
  assert.equal(run('compare', '--before', ok, '--after', ok, '--out', out).status, 0, 'a normal scorecard still works')
})

test('--out is checked before anything is measured or sent', () => {
  const r = run('repo', '--path', makeRepo({ 'a.txt': 'x' }), '--profile', 'node-react', '--send')
  assert.equal(r.status, 2)
  assert.match(r.stderr, /--out <dir> is required/)
})
