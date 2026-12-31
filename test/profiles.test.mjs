import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { TOOL_ROOT, loadJson, loadProfiles, scorecardFor } from '../src/run.mjs'
import { fillBasis, renderRepo } from '../src/render.mjs'
import { SCALE } from '../src/lib/grading.mjs'
import { makeRepo } from './helpers.mjs'
import { COLLECTORS } from '../src/collectors/index.mjs'
import { openRepo } from '../src/lib/repo.mjs'

const profileNames = readdirSync(path.join(TOOL_ROOT, 'profiles')).map(f => f.replace(/\.json$/, ''))
const namespace = m => m.replace(/^@/, '').split(/[.:|]/)[0]

for (const name of profileNames) {
  test(`profile ${name}: rules are well formed`, () => {
    const p = loadProfiles([name])
    const keys = new Set(p.collectors.map(c => c.as ?? c.id))
    const derived = new Set(p.derived.map(d => d.name))
    for (const d of p.derived) for (const m of d.ratio) assert.ok(keys.has(namespace(m)) || derived.has(m), `${name}: derived ${d.name} uses unknown ${m}`)
    for (const a of p.areas) {
      assert.ok(['measured', 'judged'].includes(a.kind), `${a.id}: kind`)
      assert.ok(a.source && ['reference', 'partly', 'tool'].includes(a.source.thresholds), `${a.id}: needs a source with thresholds reference, partly or tool`)
      assert.ok(Array.isArray(a.source.references), `${a.id}: source.references must be a list`)
      for (const r of a.source.references) assert.match(r.url, /^https:\/\//, `${a.id}: reference needs an https URL`)
      if (a.source.thresholds !== 'tool') assert.ok(a.source.references.length > 0, `${a.id}: cut-offs claimed from a reference need one`)
      if (a.source.thresholds === 'tool') assert.ok(a.source.note, `${a.id}: a tool heuristic should say so in a note`)
      if (a.kind === 'judged') { assert.ok(a.question, `${a.id}: judged areas need a question`); continue }
      assert.ok(a.basis, `${a.id}: needs a basis`)
      const last = a.rules.at(-1)
      assert.ok(!(last.all?.length) && !last.any, `${a.id}: the last rule must be a catch-all`)
      for (const r of a.rules) assert.ok(SCALE.includes(r.grade) || r.grade === 'N/A', `${a.id}: unknown grade ${r.grade}`)
      const used = [
        ...a.rules.flatMap(r => [...(r.all ?? []), ...(r.any ?? [])].map(c => c.m)),
        ...(a.caps ?? []).map(c => c.when.m),
        ...[...a.basis.matchAll(/\{([^}]+)\}/g)].map(m => m[1])
      ]
      for (const m of used) assert.ok(keys.has(namespace(m)) || derived.has(m), `${a.id}: "${m}" does not come from any collector of ${name}`)
    }
  })
}

test('the combined node-react and supabase profile has no clashing areas', () => {
  assert.ok(loadProfiles(['node-react', 'supabase']).areas.length > 10)
})

test('the system manifest only names profiles that exist', () => {
  const sys = loadJson('systems/example.json')
  for (const r of sys.repos) for (const p of r.profiles) assert.ok(profileNames.includes(p), `${p} is not a profile`)
})

test('basis text refuses to print a metric that was not collected', () => {
  assert.throws(() => fillBasis('{a.b} files', {}, 'x'), /not collected/)
  assert.equal(fillBasis('{a.b} files', { 'a.b': 12572 }, 'x'), '12,572 files')
})

test('end to end on a small app: numbers in the report come from the files', () => {
  const dir = makeRepo({
    'package.json': '{ "dependencies": { "@tanstack/react-query": "^5" } }',
    'src/a.ts': 'export const a: any = 1\n',
    'src/b.test.ts': 'test\n',
    '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n      - run: npx tsc -b\n',
    'README.md': '# app\n'
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'], now: new Date('2026-01-02') })
  assert.equal(card.metrics['size.files'], 1)
  assert.equal(card.metrics['code.any'], 1)
  assert.equal(card.metrics['testsize.files'], 1)
  assert.equal(card.metrics['deps.queryLib'], 1)
  const byId = Object.fromEntries(card.areas.map(a => [a.id, a.result]))
  assert.equal(byId['data-fetching'].grade, 'B+')
  assert.equal(byId.tests.status, 'not-checked')
  assert.equal(byId['type-safety'].grade, 'B')
  assert.equal(card.meta.checksRun, false)
  const md = renderRepo(card)
  assert.match(md, /1 use of `any`/)
  assert.match(md, /Not checked: this needs the project's own tools/)
})

test('basis formatters: yes, ok, pct and noun', () => {
  const m = { a: 0, b: 3, c: 1, d: 88.74, e: 2 }
  assert.equal(fillBasis('{a|yes} {b|yes}', m, 'x'), 'no yes')
  assert.equal(fillBasis('{a|ok} {b|ok}', m, 'x'), 'passes fails')
  assert.equal(fillBasis('{d|pct}', m, 'x'), '88.7%')
  assert.equal(fillBasis('{r|ratio}', { r: 0.624 }, 'x'), '62%')
  assert.equal(fillBasis('{c|noun:file:files} and {e|noun:file:files} and {a|noun:file:files}', m, 'x'), '1 file and 2 files and 0 files')
  assert.throws(() => fillBasis('{a|bogus}', m, 'x'), /unknown format "bogus"/)
  assert.throws(() => fillBasis('{zzz|yes}', m, 'x'), /not collected/)
})

test("the report says where the rules come from and labels the tool's own heuristics", () => {
  const area = (id, source) => ({ id, title: id.toUpperCase(), kind: 'measured', source, result: { status: 'graded', grade: 'B', capped: [], unverified: [] }, basis: 'x', rules: [{ grade: 'B', all: [] }] })
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {},
    overall: { grade: 'B', gpa: 3, gradedCount: 2, totalCount: 2 },
    areas: [area('c', { references: [{ name: 'C ref', url: 'https://example.com/c' }], thresholds: 'tool', note: 'Counts are ours.' }), area('a', { references: [{ name: 'A ref', url: 'https://example.com/a' }], thresholds: 'partly', note: 'Cut-offs are ours.' }), area('b', { references: [], thresholds: 'tool', note: 'Our own list.' })] })
  assert.match(md, /## Where the rules come from/)
  assert.match(md, /\| A \| \[A ref\]\(https:\/\/example\.com\/a\) \| The practice is from the reference\. The cut-offs between grades are this tool's\. Cut-offs are ours\. \|/)
  assert.match(md, /\| C \| \[C ref\]\(https:\/\/example\.com\/c\) \| The cut-offs are this tool's own\. Counts are ours\. \|/)
  assert.match(md, /\| B \| None \| This tool's own checklist\. No published standard found\. Our own list\. \|/)
})

test('basis: optional segments drop out when a metric was not collected; {@collector:N} lists evidence', () => {
  const collectors = { size: { evidence: [{ file: 'a.ts', note: '618 lines' }, { file: 'b.ts', note: '493 lines' }, { file: 'c.ts', note: '474 lines' }] } }
  assert.equal(fillBasis('The largest: {@size:2}.', {}, 'x', collectors), 'The largest: a.ts (618 lines), b.ts (493 lines).')
  assert.equal(fillBasis('Base.[[ Audit: {audit.total} issues.]]', {}, 'x'), 'Base.')
  assert.equal(fillBasis('Base.[[ Audit: {audit.total} issues.]]', { 'audit.total': 13 }, 'x'), 'Base. Audit: 13 issues.')
  assert.throws(() => fillBasis('{zzz}', {}, 'x'), /not collected/, 'outside an optional segment a missing metric is still an error')
  assert.throws(() => fillBasis('{@nope:2}', {}, 'x', {}), /no evidence/)
})

test('the new areas: maintainability counts demo data and inline styles, internationalisation is not graded without a setup', () => {
  const dir = makeRepo({
    'package.json': '{}',
    'src/screens/A.tsx': "import { people } from '../data/mock'\nconst x = <div style={{ color: 'red' }} />\n",
    'src/screens/B.tsx': "import { rows } from '../../data/demoRows'\n"
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  assert.equal(card.metrics['mock.demoImportsFiles'], 2)
  const byId = Object.fromEntries(card.areas.map(a => [a.id, a.result]))
  assert.equal(byId.maintainability.grade, 'B')
  assert.equal(byId.i18n.status, 'not-graded')
  assert.match(byId.i18n.ruleNote, /depends on its market/)
})

test('node-tool: a plain Node tool is graded without web-app or infrastructure areas', () => {
  const dir = makeRepo({
    'package.json': '{ "name": "t", "scripts": { "test": "node --test" }, "dependencies": {} }',
    'package-lock.json': '{}',
    'src/cli.mjs': "import { run } from './run.mjs'\nrun()\n",
    'src/run.mjs': "try { x() } catch {}\nexport const run = () => 1\n",
    'test/run.test.mjs': "import test from 'node:test'\ntest('a', () => {})\ntest('b', () => {})\n",
    'README.md': '# t\n', 'LICENSE': 'MIT\n'
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-tool'] })
  const ids = card.areas.map(a => a.id)
  assert.ok(!ids.includes('bundle-size') && !ids.includes('coupling') && !ids.includes('iam'), 'no web-app or infrastructure areas')
  const r = Object.fromEntries(card.areas.map(a => [a.id, a.result]))
  assert.equal(r['error-handling'].grade, 'B', 'one empty catch block')
  assert.equal(r.documentation.grade, 'B', 'a README and a licence')
  assert.equal(r['type-safety'].grade, 'C', 'no type checking configured')
  assert.equal(r.tests.status, 'not-checked', 'the test result needs --run-checks')
  assert.ok(card.metrics['tests.ratio'] > 0, 'test code next to source code is measured')
  assert.match(renderRepo(card), /Licence: yes/)
})

test('the tests collector reads results from several test runners', () => {
  const extract = { passed: { regex: ['^# pass (\\d+)', 'Tests\\s+(?:\\d+ failed \\| )?(\\d+) passed', 'Tests:\\s+(?:\\d+ failed, )?(\\d+) passed'] }, failed: { regex: ['^# fail (\\d+)', 'Tests\\s+(\\d+) failed', 'Tests:\\s+(\\d+) failed'], default: 0 } }
  // The fake runner is a script that prints what the real one would, so no shell quoting is involved.
  const run = text => COLLECTORS.command.run({ repo: openRepo(makeRepo({ 'out.mjs': `console.log(${JSON.stringify(text)})\n` })), runChecks: true }, { command: 'node', args: ['out.mjs'], extract }).metrics
  const node = run('# pass 12\n# fail 1'), vitest = run('Tests  3 failed | 40 passed (43)'), jest = run('Tests:       2 failed, 9 passed, 11 total')
  assert.deepEqual([node.passed, node.failed], [12, 1], 'node test runner')
  assert.deepEqual([vitest.passed, vitest.failed], [40, 3], 'vitest')
  assert.deepEqual([jest.passed, jest.failed], [9, 2], 'jest')
  assert.equal(run('Tests: 5 passed, 5 total').failed, 0, 'no failures line means none')
})

import { blankComments } from '../src/collectors/files.mjs'

test('comments are blanked without moving line numbers, and URLs survive', () => {
  const src = "const a = 1 // uses eval( here\n/* new Function(\n   x */ const u = 'https://example.com/x'\nconst re = /ab/; re.exec(s)\n"
  const out = blankComments(src)
  assert.equal(out.split('\n').length, src.split('\n').length, 'same number of lines')
  assert.doesNotMatch(out, /eval|new Function/)
  assert.match(out, /https:\/\/example\.com\/x/)
})

test('node-tool: a comment that mentions eval and RegExp.exec are not security signals; a real shell call is', () => {
  const dir = makeRepo({
    'package.json': '{}',
    'src/a.mjs': "// No eval(): rules are plain data.\nconst m = re.exec(text)\nimport { spawnSync } from 'node:child_process'\nspawnSync('git', ['x'], { shell: true })\n"
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-tool'] })
  assert.equal(card.metrics['code.evalUse'], 0)
  assert.equal(card.metrics['code.shellExec'], 1)
})

test('a folder that git ignores is not a stray folder, one it does not ignore is', () => {
  const dir = makeRepo({ 'a.txt': 'x', '.gitignore': 'out/\n' })
  const fs = process.getBuiltinModule('node:fs')
  fs.mkdirSync(`${dir}/out`); fs.writeFileSync(`${dir}/out/x.txt`, 'x')
  fs.mkdirSync(`${dir}/old`); fs.writeFileSync(`${dir}/old/x.txt`, 'x')
  const { metrics } = COLLECTORS['repo-layout'].run({ repo: openRepo(dir) }, { unwantedTracked: [] })
  assert.equal(metrics.untrackedTopLevel, 1, 'only old/ counts')
})

import { markdownToHtml, inline, findBrowser, htmlToPdf, openFile } from '../src/pdf.mjs'

test('pdf: Markdown becomes HTML with tables, headings, lists and coloured grade cells', () => {
  const html = markdownToHtml('# Title\n\nA **bold** word and `code` and [a link](https://example.com/x).\n\n- one\n- two\n\n| Area | Grade | Basis |\n| --- | --- | --- |\n| Tests | B+ | passes \\| fails |\n| Env | D | none |\n| Arch | C (judged) | x |\n')
  assert.match(html, /<h1>Title<\/h1>/)
  assert.match(html, /<strong>bold<\/strong> word and <code>code<\/code> and <a href="https:\/\/example\.com\/x">a link<\/a>/)
  assert.match(html, /<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>/)
  assert.match(html, /<th>Area<\/th><th>Grade<\/th><th>Basis<\/th>/)
  assert.match(html, /<td class="grade-b">B\+<\/td><td>passes \| fails<\/td>/)
  assert.match(html, /<td class="grade-d">D<\/td>/)
  assert.match(html, /<td class="grade-c">C \(judged\)<\/td>/)
})

test('pdf: text from a report cannot inject HTML or script links', () => {
  assert.equal(inline('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;')
  assert.equal(inline('[x](javascript:void)'), 'x')
  assert.equal(inline('`<b>`'), '<code>&lt;b&gt;</code>')
})

test('pdf: the browser is BROWSER_PATH, else Edge or Chrome, else none', () => {
  assert.equal(findBrowser({ env: { BROWSER_PATH: 'C:/b.exe' }, exists: p => p === 'C:/b.exe' }), 'C:/b.exe')
  assert.equal(findBrowser({ env: { BROWSER_PATH: 'C:/missing.exe' }, exists: () => false }), null)
  assert.match(findBrowser({ env: {}, platform: 'win32', exists: p => p.includes('Edge') }), /msedge\.exe$/)
  assert.equal(findBrowser({ env: {}, platform: 'win32', exists: () => false }), null)
  assert.equal(findBrowser({ env: {}, platform: 'linux', exists: () => false, which: n => (n === 'chromium' ? { status: 0, stdout: '/usr/bin/chromium\n' } : { status: 1, stdout: '' }) }), '/usr/bin/chromium')
})

test('pdf: opening the file never goes through a shell, whatever the file is called', () => {
  const name = 'my report & calc, (1) %PATH% ^x.pdf'
  const call = platform => {
    let seen
    openFile(name, { platform, env: { SystemRoot: 'D:\\Win' }, run: (cmd, args, opts = {}) => { seen = { cmd, args, opts } } })
    return seen
  }
  const win = call('win32')
  assert.equal(win.cmd, 'D:\\Win\\explorer.exe')
  assert.deepEqual(win.args, [`"${path.resolve(name)}"`], 'one quoted argument')
  assert.ok(!win.opts.shell)
  for (const [platform, cmd] of [['darwin', 'open'], ['linux', 'xdg-open']]) {
    const seen = call(platform)
    assert.equal(seen.cmd, cmd)
    assert.deepEqual(seen.args, [path.resolve(name)])
    assert.ok(!seen.opts.shell)
  }
})

test('pdf: the browser is asked to print the page, and a missing browser is a clear error', () => {
  assert.throws(() => htmlToPdf('<p>x</p>', 'x.pdf', { browser: null }), /No Chrome, Chromium or Edge found/)
  const dir = makeRepo({ 'a.txt': 'x' })
  const pdf = `${dir}/out.pdf`
  let args
  const run = (_b, a) => { args = a; process.getBuiltinModule('node:fs').writeFileSync(pdf, '%PDF-1.4'); return { status: 0 } }
  assert.equal(htmlToPdf('<p>x</p>', pdf, { browser: 'fake', run }), pdf)
  assert.ok(args.includes('--headless') && args.includes('--no-pdf-header-footer'))
  assert.ok(args.some(a => a.startsWith('--print-to-pdf=')) && args.some(a => a.startsWith('--user-data-dir=')))
  assert.throws(() => htmlToPdf('<p>x</p>', `${dir}/never.pdf`, { browser: 'fake', run: () => ({ status: 1, stderr: 'boom' }) }), /did not produce the PDF: boom/)
})
