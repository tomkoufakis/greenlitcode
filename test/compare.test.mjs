import test from 'node:test'
import assert from 'node:assert/strict'
import { compareCards, renderComparison } from '../src/compare.mjs'

const area = (id, grade, { kind = 'measured', weight = 1 } = {}) => ({
  id, title: id, kind, weight, basis: `${id} basis`, rules: [{ grade: grade ?? 'C', all: [] }],
  result: { status: (grade ? (kind === 'judged' ? 'judged' : 'graded') : 'not-checked'), grade, capped: [], unverified: [] }
})
const GPA = { A: 4, B: 3, C: 2, D: 1 }
const card = (areas, date, head, extra = {}) => ({
  meta: { repo: 'r', head, date, rubric: 'p@1', tool: 't', checksRun: true },
  metrics: {}, collectors: {}, areas,
  overall: { grade: extra.overall, gpa: GPA[extra.overall] ?? 0, gradedCount: areas.length, totalCount: areas.length }
})

const before = card([area('tests', 'D', { weight: 3 }), area('lint', 'C'), area('docs', 'B'), area('arch', 'C', { kind: 'judged', weight: 4 }), area('audit', null)], '2026-01-01', 'aaa', { overall: 'C' })
const after = card([area('tests', 'B', { weight: 3 }), area('lint', 'C'), area('docs', 'C'), area('arch', 'C+', { kind: 'judged', weight: 4 }), area('audit', 'A')], '2026-02-01', 'bbb', { overall: 'B' })

test('areas are sorted into better, worse, unchanged, variation and not compared', () => {
  const kinds = Object.fromEntries(compareCards(before, after).rows.map(r => [r.id, r.kind]))
  assert.deepEqual(kinds, { tests: 'up', lint: 'same', docs: 'down', arch: 'variation', audit: 'not-compared' })
})

test('the report leads with the stage change and the overall grade change', () => {
  const md = renderComparison(before, after)
  assert.match(md, /^# Progress: r\r?\n\r?\n## Development Stage: Pilot-ready to Production-ready/)
  assert.match(md, /Overall: \*\*C\*\* to \*\*B\*\* \(weighted average 2 to 3, up\)/)
  assert.match(md, /Better: 1\. Worse: 1\. Unchanged: 1\. Within normal variation: 1\. Not compared: 1\./)
})

test('a one-step change in a judged area is variation, not progress', () => {
  const md = renderComparison(before, after)
  assert.match(md, /## Within normal variation[\s\S]*arch: C to C\+/)
  assert.doesNotMatch(md, /## What got better[\s\S]*\| arch \|/)
})

test('a measured area that went up is listed with its step count and current basis', () => {
  assert.match(renderComparison(before, after), /\| tests \| D to B \| 5 steps \| tests basis \|/)
})

test('a worse area is reported plainly', () => {
  assert.match(renderComparison(before, after), /## What got worse[\s\S]*\| docs \| B to C \| 3 steps \|/)
})

test('a missing grade in one run is not compared, with the reason', () => {
  assert.match(renderComparison(before, after), /\*\*audit\.\*\* Before: not checked\. After: A\./)
})

test('a different rubric version is called out', () => {
  const other = { ...after, meta: { ...after.meta, rubric: 'p@2' } }
  assert.match(renderComparison(before, other), /The rules changed between the runs/)
})

test('a note is printed under the stage, and different repositories are refused', () => {
  assert.match(renderComparison(before, after, { note: 'Sample only.' }), /> Sample only\./)
  assert.throws(() => compareCards(before, { ...after, meta: { ...after.meta, repo: 'other' } }), /different repositories/)
  assert.throws(() => compareCards(before, { kind: 'system' }), /not a repository scorecard/)
})

test('different numbers of graded areas are called out next to the overall grade', () => {
  const fewer = { ...before, overall: { ...before.overall, gradedCount: 3, totalCount: 5 } }
  assert.match(renderComparison(fewer, after), /graded different numbers of areas\*\* \(3 of 5 first, 5 of 5 later\)/)
  assert.doesNotMatch(renderComparison(before, after), /different numbers of areas/)
})
