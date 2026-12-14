import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { detectPackageManager, command } from '../src/collectors/command.mjs'
import { raisingTheGrade, unmetForNext } from '../src/improve.mjs'
import { renderRepo, fillBasis } from '../src/render.mjs'
import { scorecardFor } from '../src/run.mjs'
import { gradeArea } from '../src/lib/grading.mjs'
import { makeRepo } from './helpers.mjs'

const dirWith = (...files) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pm-test-'))
  for (const f of files) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), '') }
  return { base: dir, root: dir }
}

test('the package manager comes from the lock file', () => {
  assert.equal(detectPackageManager(dirWith('bun.lock')), 'bun')
  assert.equal(detectPackageManager(dirWith('bun.lockb')), 'bun')
  assert.equal(detectPackageManager(dirWith('pnpm-lock.yaml')), 'pnpm')
  assert.equal(detectPackageManager(dirWith('yarn.lock')), 'yarn')
  assert.equal(detectPackageManager(dirWith('package-lock.json')), 'npm')
  assert.equal(detectPackageManager(dirWith('package.json')), 'npm')
})

test('a lock file in the repository root counts when the app is in a sub-folder', () => {
  const root = dirWith('pnpm-lock.yaml').root
  const app = path.join(root, 'app'); mkdirSync(app)
  assert.equal(detectPackageManager({ base: app, root }), 'pnpm')
})

test('a package manager the audit is not read for is skipped, with the reason', () => {
  const r = command.run({ repo: dirWith('bun.lock'), runChecks: true }, { command: '{pm}', argsByPm: { npm: ['audit', '--json'] }, extract: {} })
  assert.match(r.skipped, /not read for bun projects/)
})

test('scripts run with the project\'s tool, or npm when that tool is not installed', () => {
  const r = command.run({ repo: dirWith('yarn.lock'), runChecks: true }, { command: '{pm}', args: ['--version'], extract: {} })
  assert.equal(r.metrics.exitCode, 0)
})

test('copied-in folders from the profile are left out, and say so in the report', () => {
  const dir = makeRepo({ 'src/App.tsx': 'export const a = 1\n', 'src/components/ui/sidebar.tsx': 'export const b = 2\n'.repeat(500), 'package.json': '{}' })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  assert.equal(card.metrics['size.files'], 1)
  assert.equal(card.metrics['size.overHard'], 0)
  assert.ok(card.meta.skipped.some(s => s.glob === 'src/components/ui/**'))
  assert.match(renderRepo(card), /Not counted as the team's code:\*\* `src\/components\/ui\/\*\*`/)
})

test('--exclude adds folders to leave out, and is recorded', () => {
  const dir = makeRepo({ 'src/App.tsx': 'export const a = 1\n', 'src/generated/api.ts': 'export const b = 2\n', 'package.json': '{}' })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'], exclude: ['src/generated/**'] })
  assert.equal(card.metrics['size.files'], 1)
  assert.ok(card.meta.skipped.some(s => s.glob === 'src/generated/**' && /--exclude/.test(s.why)))
})

const area = extra => ({
  id: 'x', title: 'X', kind: 'measured', weight: 1, rules: [
    { grade: 'A', all: [{ m: 'f.a', op: '==', v: 1, action: 'Add the A thing.' }, { m: 'f.b', op: '==', v: 1, action: 'Add the B thing.' }] },
    { grade: 'C', all: [] }], ...extra
})

test('the step is made from the conditions that do not hold yet', () => {
  assert.equal(unmetForNext(area(), { 'f.a': 1, 'f.b': 0 }).action, 'Add the B thing.')
  assert.equal(unmetForNext(area(), { 'f.a': 0, 'f.b': 0 }).action, 'Add the A thing. Add the B thing.')
})

test('a condition without an action falls back to the area wording', () => {
  const a = area({ improve: { action: 'Do the general thing.', effort: 'Small' } })
  a.rules[0].all[1] = { m: 'f.b', op: '==', v: 1 }
  const m = { 'f.a': 0, 'f.b': 0 }
  const rows = raisingTheGrade([{ ...a, result: gradeArea(a, m) }], m)
  assert.equal(rows[0].action, 'Do the general thing.')
})

test('steps can name evidence, and leave the optional part out when there is none', () => {
  const a = area({ improve: { action: 'Split the biggest files[[ ({@size:2})]].', effort: 'Medium' }, rules: [{ grade: 'A', all: [{ m: 'f.a', op: '==', v: 1 }] }, { grade: 'C', all: [] }] })
  const m = { 'f.a': 0 }
  const graded = [{ ...a, result: gradeArea(a, m) }]
  const withEvidence = raisingTheGrade(graded, m, { fill: (t, id) => fillBasis(t, m, id, { size: { evidence: [{ file: 'a.ts', note: '633 lines' }, { file: 'b.ts', note: '511 lines' }] } }) })
  assert.equal(withEvidence[0].action, 'Split the biggest files (a.ts (633 lines), b.ts (511 lines)).')
  const without = raisingTheGrade(graded, m, { fill: (t, id) => fillBasis(t, m, id, {}) })
  assert.equal(without[0].action, 'Split the biggest files.')
})

const capped = collectors => ({
  meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: true }, metrics: {}, collectors,
  overall: { grade: 'B', gpa: 3, gradedCount: 1, totalCount: 1 },
  areas: [{ id: 's', title: 'Supply', kind: 'measured', weight: 2, basis: 'basis text', rules: [{ grade: 'B', all: [] }], result: { status: 'graded', grade: 'B', capped: [], unverified: ['audit.critical'] } }]
})

test('the report says why a check could not be run, and only asks for --run-checks when that is the reason', () => {
  assert.match(renderRepo(capped({ audit: { status: 'skipped', reason: 'needs --run-checks' } })), /Add `--run-checks` to include them/)
  const md = renderRepo(capped({ audit: { status: 'skipped', reason: 'the dependency audit is not read for bun projects yet' } }))
  assert.match(md, /Some checks could not be run \(audit: the dependency audit is not read for bun projects yet\)/)
  assert.doesNotMatch(md, /Add `--run-checks`/)
  assert.match(renderRepo(capped({ audit: { status: 'ok', metrics: { exitCode: 1 }, evidence: [] } })), /it ran, but its result could not be read/)
})

test('{@key:N|files} lists each file once, without notes', () => {
  const ev = { mock: { evidence: [{ file: 'a.tsx', note: 'import x' }, { file: 'a.tsx', note: 'import y' }, { file: 'b.tsx', note: 'import z' }] } }
  assert.equal(fillBasis('See {@mock:3|files}.', {}, 'x', ev), 'See a.tsx, b.tsx.')
  assert.equal(fillBasis('See {@mock:3}.', {}, 'x', ev), 'See a.tsx (import x), a.tsx (import y), b.tsx (import z).')
})

const wf = run => `jobs:\n  t:\n    steps:\n      - uses: actions/checkout@v4\n      - run: ${run}\n`
const pkg = scripts => JSON.stringify({ scripts })

test('CI that runs a package script is seen to run what the script runs', () => {
  const dir = makeRepo({
    'package.json': pkg({ typecheck: 'tsc -b', lint: 'eslint .', check: 'npm run typecheck && npm run lint', test: 'vitest run' }),
    '.github/workflows/ci.yml': wf('bun run check')
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  assert.ok(card.metrics['ci.typecheckInCi'] > 0, 'tsc is behind check -> typecheck')
  assert.ok(card.metrics['ci.lintInCi'] > 0, 'eslint is behind check -> lint')
  assert.equal(card.metrics['ci.testInCi'], 0, 'the test script is not run by this workflow')
  assert.ok(card.collectors.ci.evidence.some(e => /runs the "check" script/.test(e.note)))
})

test('a workflow that does not run the script does not count, and direct commands still do', () => {
  const dir = makeRepo({ 'package.json': pkg({ typecheck: 'tsc -b' }), '.github/workflows/ci.yml': wf('npm run build && npx tsc --noEmit') })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  assert.ok(card.metrics['ci.typecheckInCi'] > 0, 'a direct tsc call counts')
  const none = scorecardFor({ repoPath: makeRepo({ 'package.json': pkg({ typecheck: 'tsc -b' }), '.github/workflows/ci.yml': wf('echo typecheck') }), profileNames: ['node-react'] })
  assert.equal(none.metrics['ci.typecheckInCi'], 0, 'the word alone is not a script call')
})

test('scripts are read from the app folder when the workflow lives at the root', () => {
  const dir = makeRepo({ 'web/package.json': pkg({ typecheck: 'vue-tsc --noEmit' }), '.github/workflows/ci.yml': wf('pnpm run typecheck') })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'], appDir: 'web' })
  assert.ok(card.metrics['ci.typecheckInCi'] > 0)
})

test('other package managers and flags before the script name are understood', () => {
  const dir = makeRepo({ 'package.json': pkg({ 'lint:ci': 'eslint --max-warnings 0 .' }), '.github/workflows/ci.yml': wf('yarn --silent lint:ci') })
  assert.ok(scorecardFor({ repoPath: dir, profileNames: ['node-react'] }).metrics['ci.lintInCi'] > 0)
})

test('a script that calls itself through another does not loop', () => {
  const dir = makeRepo({ 'package.json': pkg({ a: 'npm run b', b: 'npm run a' }), '.github/workflows/ci.yml': wf('npm run a') })
  assert.doesNotThrow(() => scorecardFor({ repoPath: dir, profileNames: ['node-react'] }))
})

// The audit output is faked by a small script, so the tests need neither bun nor a network.
import { writeFileSync as writeFile } from 'node:fs'
const fakeAudit = (output, exitCode) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'audit-test-'))
  writeFile(path.join(dir, 'audit.cjs'), `process.stdout.write(${JSON.stringify(output)}); process.exit(${exitCode})`)
  return { repo: { base: dir, root: dir }, args: ['audit.cjs'] }
}
const extract = {
  critical: { json: 'metadata.vulnerabilities.critical', countJson: { severity: 'critical' } },
  high: { json: 'metadata.vulnerabilities.high', countJson: { severity: 'high' } },
  total: { json: 'metadata.vulnerabilities.total', countJson: {} }
}
const run = (output, exitCode) => { const f = fakeAudit(output, exitCode); return command.run({ repo: f.repo, runChecks: true }, { command: 'node', args: f.args, extract }) }

test('a bun-style report is counted by severity, across packages', () => {
  const report = { lodash: [{ id: 1, severity: 'high', title: 'a' }, { id: 2, severity: 'moderate', title: 'b' }], minimist: [{ id: 3, severity: 'critical', title: 'c' }, { id: 4, severity: 'high', title: 'd' }] }
  const r = run(JSON.stringify(report), 1)
  assert.deepEqual([r.metrics.critical, r.metrics.high, r.metrics.total], [1, 2, 4])
})

test('an empty report is zero, and so is silence with a successful exit', () => {
  assert.deepEqual([run('{}', 0).metrics.critical, run('{}', 0).metrics.total], [0, 0])
  assert.equal(run('No vulnerabilities found', 0).metrics.high, 0)
})

test('npm\'s own totals are used when they are there', () => {
  const r = run(JSON.stringify({ metadata: { vulnerabilities: { critical: 2, high: 5, total: 9 } } }), 1)
  assert.deepEqual([r.metrics.critical, r.metrics.high, r.metrics.total], [2, 5, 9])
})

test('an error report is never counted as a clean audit', () => {
  const r = run(JSON.stringify({ error: { code: 'ENOLOCK', summary: 'needs a lock file' } }), 1)
  assert.equal(r.metrics.critical, undefined)
  assert.ok(r.evidence.some(e => /the tool reported an error/.test(e.note)))
  assert.equal(run('error: lockfile not found', 1).metrics.high, undefined, 'text output with a failing exit is unread')
})

test('a package manager without a production-only audit says so in its own words', () => {
  const r = command.run({ repo: dirWith('bun.lock'), runChecks: true }, { command: '{pm}', argsByPm: { npm: ['audit'] }, unsupported: 'a production-only audit is not available for {pm} projects', extract: {} })
  assert.equal(r.skipped, 'a production-only audit is not available for bun projects')
})

test('a package manager that is not installed is a clear skip, not a failure', () => {
  const saved = process.env.PATH
  process.env.PATH = ''
  try {
    const r = command.run({ repo: dirWith('bun.lock'), runChecks: true }, { command: '{pm}', argsByPm: { npm: ['audit', '--json'], bun: ['audit', '--json'] }, extract: {} })
    assert.match(r.skipped, /bun is not installed on this machine, so the dependency audit was not run\. Install bun and run again\./)
  } finally { process.env.PATH = saved }
})
