import test from 'node:test'
import assert from 'node:assert/strict'
import { openRepo, globToRegExp } from '../src/lib/repo.mjs'
import { COLLECTORS } from '../src/collectors/index.mjs'
import { contractCollector } from '../src/system.mjs'
import { makeRepo } from './helpers.mjs'

const run = (id, dir, options = {}, extra = {}) => COLLECTORS[id].run({ repo: openRepo(dir), runChecks: false, ...extra }, options)

test('globs: ** crosses folders, * does not, braces alternate', () => {
  assert.ok(globToRegExp('src/**/*.{ts,tsx}').test('src/a/b/c.tsx'))
  assert.ok(globToRegExp('src/**/*.{ts,tsx}').test('src/c.ts'))
  assert.ok(!globToRegExp('src/*.ts').test('src/a/c.ts'))
  assert.ok(!globToRegExp('*.tf').test('modules/a.tf'))
})

test('source-size counts lines and lists files over the limits', () => {
  const dir = makeRepo({
    'src/big.ts': 'x\n'.repeat(12),
    'src/mid.ts': 'x\n'.repeat(7),
    'src/small.ts': 'x\n'.repeat(2),
    'src/small.test.ts': 'x\n'.repeat(50)
  })
  const { metrics, evidence } = run('source-size', dir, { include: ['src/**/*.ts'], exclude: ['**/*.test.ts'], hard: 10, soft: 5 })
  assert.deepEqual(metrics, { files: 3, lines: 21, overHard: 1, overSoftOnly: 1, hardLimit: 10, softLimit: 5 })
  assert.equal(evidence[0].file, 'src/big.ts')
})

test('source-size refuses to run without explicit limits', () => {
  assert.throws(() => run('source-size', makeRepo({ 'a.ts': 'x' }), {}), /limits/)
})

test('pattern-count reports counts, files and line numbers', () => {
  const dir = makeRepo({ 'src/a.ts': 'const a: any = 1\nlet b = x as any\n', 'src/b.ts': 'ok\n' })
  const { metrics, evidence } = run('pattern-count', dir, { include: ['src/**'], patterns: { any: ':\\s*any\\b|\\bas any\\b' } })
  assert.equal(metrics.any, 2)
  assert.equal(metrics.anyFiles, 1)
  assert.deepEqual(evidence.map(e => e.line), [1, 2])
})

test('workflow-actions tells SHA pins from tags, skips local actions, lists environments', () => {
  const sha = 'a'.repeat(40)
  const dir = makeRepo({
    '.github/workflows/ci.yml': `jobs:\n  a:\n    environment: DEV\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@${sha}\n      - uses: ./.github/actions/local\n`
  })
  const { metrics } = run('workflow-actions', dir)
  assert.deepEqual(metrics, { workflows: 1, actionRefs: 2, pinnedToSha: 1, pinnedToTag: 1, environments: 1 })
})

test('tf-iam counts broad grants and tf-structure counts resources', () => {
  const dir = makeRepo({
    'main.tf': 'resource "aws_iam_role" "a" {}\nresource "aws_s3_bucket" "b" {}\ndata "archive_file" "z" {}\nstatement { Resource = "*" }\n',
    'README.md': 'attach arn:aws:iam::aws:policy/AdministratorAccess\n',
    '.terraform.lock.hcl': ''
  })
  const iam = run('tf-iam', dir).metrics
  assert.equal(iam.adminPolicy, 1)
  assert.equal(iam.resourceWildcard, 1)
  assert.equal(iam.iamRoles, 1)
  const s = run('tf-structure', dir).metrics
  assert.equal(s.resources, 2)
  assert.equal(s.lambdaZipsBuiltByTerraform, 1)
  assert.equal(s.lockfile, 1)
})

test('lambda-inventory finds Lambdas and which have tests', () => {
  const dir = makeRepo({
    'lambda/a/index.mjs': 'a\nb\n', 'lambda/a/index.test.mjs': 't\n',
    'lambda/b/index.mjs': 'a\nb\nc\n'
  })
  const { metrics } = run('lambda-inventory', dir, { dir: 'lambda' })
  assert.deepEqual(metrics, { lambdas: 2, lambdaLines: 5, lambdasWithTests: 1, lambdasWithoutTests: 1, largestLambdaLines: 3 })
})

test('repo-layout flags unwanted tracked files and untracked folders', () => {
  const dir = makeRepo({ 'a.ts': 'x', 'design/export.zip': 'z', 'ws.code-workspace': '{}' })
  const { mkdirSync, writeFileSync } = process.getBuiltinModule('node:fs')
  mkdirSync(`${dir}/old-version/dist`, { recursive: true })
  writeFileSync(`${dir}/old-version/dist/x.js`, 'x')
  const { metrics } = run('repo-layout', dir, { unwantedTracked: ['**/*.zip', '**/*.code-workspace'] })
  assert.equal(metrics.trackedUnwanted, 2)
  assert.equal(metrics.untrackedTopLevel, 1)
})

test('appDir narrows the files read but not what other scopes can see', () => {
  const dir = makeRepo({ 'app/src/a.ts': 'x\n', '.github/workflows/ci.yml': '- uses: a/b@v1\n' })
  const repo = openRepo(dir, { appDir: 'app' })
  assert.deepEqual(repo.files, ['src/a.ts'])
  assert.equal(openRepo(dir).files.length, 2)
})

test('command is skipped without --run-checks and reports a missing program as an error', () => {
  const dir = makeRepo({ 'a.txt': 'x' })
  assert.deepEqual(run('command', dir, { command: 'node', args: ['-v'] }), { skipped: 'needs --run-checks' })
  const r = run('command', dir, { command: 'definitely-not-a-real-program-xyz', args: [] }, { runChecks: true })
  assert.ok(r.error, 'expected an error')
})

test('command reads numbers from output and from JSON', () => {
  const dir = makeRepo({ 'a.txt': 'x' })
  const r = run('command', dir, {
    command: 'node', args: ['-e', '"console.log(\'Tests  7 passed (7)\'); console.log(JSON.stringify({metadata:{v:{high:2}}}))"'],
    extract: { passed: { regex: 'Tests\\s+(\\d+) passed' }, failed: { regex: 'Tests\\s+(\\d+) failed', default: 0 } }
  }, { runChecks: true })
  assert.equal(r.metrics.exitCode, 0)
  assert.equal(r.metrics.passed, 7)
  assert.equal(r.metrics.failed, 0)
})

test('contract: names a consumer uses must be defined by the provider', () => {
  const provider = openRepo(makeRepo({ 'supabase/migrations/1.sql': 'create table public.profiles (id int);\ncreate or replace function public.waitlist_join() returns void as $$ $$;\n' }))
  const consumer = openRepo(makeRepo({
    'lambda/x/index.mjs': "await rpc('waitlist_join', {})\nawait rpc('waitlist_gone', {})\nfetch(`${U}/rest/v1/profiles?id=eq.1`)\nfetch(`${U}/rest/v1/rpc/audit_missing`)\n",
    'lambda/x/index.test.mjs': "rpc('ignored_in_tests')"
  }))
  const { metrics, evidence } = contractCollector({ ui: provider, infra: consumer }, {
    provider: { repo: 'ui', sql: ['supabase/migrations/*.sql'] },
    consumers: [{ repo: 'infra', include: ['lambda/**/*.mjs'], exclude: ['**/*.test.mjs'] }]
  })
  assert.equal(metrics.providerNames, 2)
  assert.equal(metrics.consumerRefs, 4)
  assert.equal(metrics.unresolved, 2)
  assert.deepEqual(evidence.filter(e => e.file).map(e => e.note.split('"')[1]).sort(), ['audit_missing', 'waitlist_gone'])
})

test('command lists a metric it could not read from JSON output instead of hiding it', () => {
  const dir = makeRepo({ 'out.mjs': "console.log('not json at all')\n" })
  const r = run('command', dir, { command: 'node', args: ['out.mjs'], extract: { total: { json: 'metadata.total' } } }, { runChecks: true })
  assert.equal(r.metrics.total, undefined)
  assert.match(r.evidence.map(e => e.note).join('\n'), /could not read total from the output/)
})
