import test from 'node:test'
import assert from 'node:assert/strict'
import { gradeArea, overall, letter } from '../src/lib/grading.mjs'

const area = {
  id: 'x', kind: 'measured',
  rules: [
    { grade: 'A', all: [{ m: 'a.n', op: '==', v: 0 }] },
    { grade: 'B', any: [{ m: 'a.n', op: '<=', v: 2 }, { m: 'a.big', op: '==', v: 1 }] },
    { grade: 'C', all: [] }
  ],
  caps: [{ when: { m: 'b.exit', op: '!=', v: 0 }, max: 'C', why: 'check fails' }]
}

test('the first matching rule wins', () => {
  assert.equal(gradeArea(area, { 'a.n': 0, 'a.big': 0 }).grade, 'A')
  assert.equal(gradeArea(area, { 'a.n': 2, 'a.big': 0 }).grade, 'B')
  assert.equal(gradeArea(area, { 'a.n': 9, 'a.big': 0 }).grade, 'C')
})

test('a rule that cannot be decided because a metric is missing means not-checked, never a guess', () => {
  const r = gradeArea(area, { 'a.n': 9 })
  assert.equal(r.status, 'not-checked')
  assert.deepEqual(r.missing, ['a.big'])
})

test('a rule that already holds does not need the metrics only lower rules use', () => {
  assert.equal(gradeArea(area, { 'a.n': 0 }).grade, 'A')
})

test('a false condition decides a rule even when another metric is missing; a rule can carry its own basis', () => {
  const a = { id: 'tests', kind: 'measured', rules: [
    { grade: 'A', all: [{ m: 't.failed', op: '==', v: 0 }, { m: 't.lines', op: '>=', v: 85 }] },
    { grade: 'C-', all: [{ m: 't.failed', op: '>', v: 0 }], basis: '{t.failed} fail' },
    { grade: 'D', all: [] }
  ] }
  const failing = gradeArea(a, { 't.failed': 1 })
  assert.equal(failing.grade, 'C-')
  assert.equal(failing.basis, '{t.failed} fail')
  assert.equal(gradeArea(a, { 't.failed': 0 }).status, 'not-checked', 'passing but no coverage cannot be graded')
})

test('a cap lowers the grade and says why', () => {
  const r = gradeArea(area, { 'a.n': 0, 'a.big': 0, 'b.exit': 1 })
  assert.equal(r.grade, 'C')
  assert.deepEqual(r.capped, ['check fails'])
})

test('a cap never raises a grade', () => {
  const r = gradeArea(area, { 'a.n': 9, 'a.big': 0, 'b.exit': 1 })
  assert.equal(r.grade, 'C')
  assert.deepEqual(r.capped, [])
})

test('an uncollected cap metric is reported as unverified', () => {
  const r = gradeArea(area, { 'a.n': 0, 'a.big': 0 })
  assert.equal(r.grade, 'A')
  assert.deepEqual(r.unverified, ['b.exit'])
})

test('grade N/A means deliberately not graded', () => {
  const r = gradeArea({ id: 'y', kind: 'measured', rules: [{ grade: 'N/A', all: [], note: 'nothing to measure' }] }, {})
  assert.deepEqual(r, { status: 'not-graded', ruleNote: 'nothing to measure' })
})

test('judged areas wait for the judge', () => {
  assert.equal(gradeArea({ id: 'j', kind: 'judged' }, {}).status, 'pending-judgment')
})

test('an area whose rules can all fail is a profile error', () => {
  assert.throws(() => gradeArea({ id: 'z', kind: 'measured', rules: [{ grade: 'A', all: [{ m: 'a', op: '==', v: 1 }] }] }, { a: 2 }), /catch-all/)
})

test('an unknown operator is rejected', () => {
  assert.throws(() => gradeArea({ id: 'z', kind: 'measured', rules: [{ grade: 'A', all: [{ m: 'a', op: '~=', v: 1 }] }] }, { a: 2 }), /Unknown operator/)
})

const graded = grade => ({ result: { status: 'graded', grade } })

test('overall is a grade-point average', () => {
  assert.equal(overall([graded('A'), graded('C')]).grade, 'B')
  assert.equal(letter(2.3), 'C+')
})

test('overall needs at least half of the areas graded', () => {
  const pending = { result: { status: 'pending-judgment' } }
  assert.equal(overall([graded('A'), pending, pending]).grade, null)
  assert.equal(overall([graded('A'), graded('A'), pending]).grade, 'A')
})
