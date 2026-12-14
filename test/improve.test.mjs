import test from 'node:test'
import assert from 'node:assert/strict'
import { raisingTheGrade, unmetForNext } from '../src/improve.mjs'
import { gradeArea } from '../src/lib/grading.mjs'
import { renderRepo } from '../src/render.mjs'

const area = (id, extra = {}) => ({
  id, title: id.toUpperCase(), kind: 'measured',
  rules: [
    { grade: 'A', all: [{ m: 'x.deps', op: '==', v: 1 }, { m: 'x.tags', op: '==', v: 0 }] },
    { grade: 'B', any: [{ m: 'x.deps', op: '==', v: 1 }, { m: 'x.tags', op: '==', v: 0 }] },
    { grade: 'C', all: [] }
  ],
  ...extra
})
const graded = (a, metrics) => ({ ...a, result: gradeArea(a, metrics) })

test('the next better rule lists exactly the conditions that do not hold yet', () => {
  const m = { 'x.deps': 0, 'x.tags': 3 }
  assert.deepEqual(unmetForNext(area('a'), m), { from: 'C', to: 'B', unmet: ['one of: x.deps is 1 (now 0); x.tags is 0 (now 3)'] })
  const m2 = { 'x.deps': 1, 'x.tags': 3 }
  assert.deepEqual(unmetForNext(area('a'), m2).unmet, ['x.tags is 0 (now 3)'])
})

test('an area already on its best rule has nothing to raise', () => {
  assert.equal(unmetForNext(area('a'), { 'x.deps': 1, 'x.tags': 0 }), null)
})

test('rows are ordered easiest first, then by lift, and use the profile wording', () => {
  const m = { 'x.deps': 0, 'x.tags': 3 }
  const areas = [
    graded(area('big', { improve: { action: 'Do the big thing.', effort: 'Large' } }), m),
    graded(area('small', { improve: { action: 'Do the small thing.', effort: 'Small' } }), m)
  ]
  const rows = raisingTheGrade(areas, m)
  assert.deepEqual(rows.map(r => r.areaId), ['small', 'big'])
  assert.equal(rows[0].action, 'Do the small thing.')
  assert.equal(`${rows[0].from} to ${rows[0].to}`, 'C to B')
})

test('a grade held down by a cap lists removing the cap first', () => {
  const a = area('capped', { caps: [{ when: { m: 'x.audit', op: '>', v: 0 }, max: 'C', why: 'a high advisory' }], improve: { action: 'Fix advisories.', effort: 'Small' } })
  const m = { 'x.deps': 1, 'x.tags': 0, 'x.audit': 2 }
  const [row] = raisingTheGrade([graded(a, m)], m)
  assert.equal(row.from, 'C')
  assert.match(row.needs[0], /remove the cap: a high advisory/)
})

test('the report has the sections of the original cards: intro, overall, areas, raising the grade', () => {
  const m = { 'x.deps': 0, 'x.tags': 3, 'size.files': 112, 'size.lines': 12572 }
  const things = { a: 'Write the first unrelated thing.', b: 'Replace another separate item entirely.', c: 'Remove stray folders nobody uses.', d: 'Document onboarding steps clearly.' }
  const areas = ['a', 'b', 'c', 'd'].map(id => graded(area(id, { basis: '{x.tags} tags', improve: { action: things[id], effort: 'Small' } }), m))
  const md = renderRepo({ meta: { repo: 'r', head: 'abc', date: '2026-01-01', rubric: 'p@1', tool: 't', checksRun: false, appDir: null },
    metrics: m, collectors: { tests: { status: 'skipped', reason: 'needs --run-checks' } }, overall: { grade: 'C', gpa: 2, gradedCount: 4, totalCount: 4 }, areas })
  assert.match(md, /^# Scorecard: r/)
  assert.match(md, /\*\*Source counts:\*\* 112 source files, 12,572 lines/)
  assert.match(md, /not run\. Add `--run-checks`/)
  assert.match(md, /Overall: \*\*C\*\*/)
  assert.match(md, /Strongest: .* Weakest: /)
  assert.match(md, /\| Area \| Grade \| Basis \|/)
  assert.match(md, /## Raising the grade/)
  assert.match(md, /\| 1 \| Write the first unrelated thing\. \| A C to B \| Small \|/)
  assert.match(md, /Collectors that did not report/)
})

import { mergeSimilar, similarity } from '../src/improve.mjs'

test('near-identical actions from two areas become one row that lists both areas', () => {
  const a = 'Deploy Lambda code from its own pipeline instead of through the infrastructure apply.'
  const b = 'Deploy the Lambda functions from their own pipeline instead of through the infrastructure apply.'
  assert.ok(similarity(a, b) >= 0.6)
  assert.ok(similarity(a, 'Add alarms for failed scheduled jobs.') < 0.3)
  const rows = mergeSimilar([{ action: a, area: 'Coupling', from: 'D', to: 'C' }, { action: b, area: 'Architecture', from: 'C', judged: true }, { action: 'Add alarms for failed scheduled jobs.', area: 'Reliability', from: 'C', judged: true }])
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0].also.map(r => r.area), ['Architecture'])
})

test('areas are grouped into sections, and judged details sit outside the table', () => {
  const mk = (id, group, status = 'graded') => ({ id, title: id, group, kind: status === 'judged' ? 'judged' : 'measured', weight: 1, basis: 'x', rules: [{ grade: 'B', all: [] }],
    result: status === 'judged' ? { status, grade: 'B', runs: ['B'], confidence: 'high', rationale: 'Short rationale.', findings: [{ file: 'f.ts', line: 3, claim: 'a claim' }], missing: ['a thing'], actions: [], capped: [] } : { status, grade: 'B', capped: [], unverified: [] } })
  const areas = [mk('one', 'Code quality'), mk('two', 'Architecture'), mk('three', 'Code quality'), mk('rev', 'Architecture', 'judged')]
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {}, overall: { grade: 'B', gpa: 3, gradedCount: 4, totalCount: 4 }, areas })
  assert.ok(md.indexOf('## Code quality') < md.indexOf('## Architecture'), 'groups appear in the order they first occur')
  assert.match(md, /## Code quality\n\n\| Area \| Grade \| Basis \|\n\| --- \| --- \| --- \|\n\| one \|[^\n]*\n\| three \|/)
  assert.match(md, /\| rev \| B \(judged\) \| Short rationale\. Review details are below\. \|/)
  assert.match(md, /## How the judged areas were reviewed[\s\S]*\*\*rev: B\.\*\* one run, B, so no consistency check; confidence high\.[\s\S]*- `f\.ts:3`: a claim[\s\S]*Not shown to the judge: a thing\./)
})

test('a rule can name the step that reaches it, instead of the area default', () => {
  const m = { 'x.lint': 1, 'x.fmt': 0 }
  const a = area('lint', { improve: { action: 'Add a linter and a formatter.', effort: 'Small' }, rules: [
    { grade: 'A', all: [{ m: 'x.lint', op: '==', v: 1 }, { m: 'x.fmt', op: '==', v: 1 }], action: 'Add a formatter.' },
    { grade: 'C', all: [] }] })
  const rows = raisingTheGrade([graded(a, m)], m)
  assert.equal(rows[0].action, 'Add a formatter.')
})
