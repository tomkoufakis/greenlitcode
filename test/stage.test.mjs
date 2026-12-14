import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { stageOf, stageSection, whoDoesIt, OWNERS } from '../src/stage.mjs'
import { raisingTheGrade } from '../src/improve.mjs'
import { renderRepo } from '../src/render.mjs'

const area = (id, grade, weight = 1) => ({ id, title: id, weight, kind: 'measured', basis: 'x', rules: [{ grade, all: [] }], result: { status: 'graded', grade, capped: [], unverified: [] } })

test('stage follows the overall grade and the weakest critical area', () => {
  assert.equal(stageOf({ grade: 'A-' }, [area('a', 'A-', 3)]), 2)
  assert.equal(stageOf({ grade: 'B' }, [area('a', 'C-', 3)]), 1, 'a critical C- keeps it out of production')
  assert.equal(stageOf({ grade: 'B' }, [area('a', 'D', 3)]), 1, 'one critical D still allows pilot-ready, but not production-ready')
  assert.equal(stageOf({ grade: 'B' }, [area('a', 'D', 3), area('b', 'D', 3)]), 0, 'two critical areas at D keep it a prototype')
  assert.equal(stageOf({ grade: 'B' }, [area('a', 'F', 3)]), 0, 'a critical F keeps it a prototype')
  assert.equal(stageOf({ grade: 'D' }, [area('a', 'D', 1)]), 0)
  assert.equal(stageOf({ grade: null }, []), null)
})

test('a weak hygiene area does not block a stage', () => {
  assert.equal(stageOf({ grade: 'B' }, [area('a', 'B', 3), area('lint', 'D', 1)]), 2)
})

test('section names the blockers and who does each step', () => {
  const card = { overall: { grade: 'C+' }, areas: [area('security', 'C-', 3), area('lint', 'B', 1)] }
  const rows = [
    { areaId: 'lint', action: 'Add a formatter', effort: 'Small', owner: 'assistant' },
    { areaId: 'security', action: 'Remove shell calls', effort: 'Medium', owner: 'engineer' }
  ]
  const md = stageSection(card, rows).join('\n')
  assert.match(md, /\*\*Pilot-ready\.\*\*/)
  assert.match(md, /To reach Production-ready:\*\* security: C- is below C/)
  assert.match(md, /Remove shell calls \| Needs an engineer \| Medium/)
  assert.doesNotMatch(md, /Add a formatter/, 'steps for areas that are not blocking come second')
})

test('the owner comes from the profile, and defaults to an engineer', () => {
  assert.equal(whoDoesIt({ owner: 'assistant' }), 'Ask your AI assistant')
  assert.equal(whoDoesIt({ owner: 'you' }), 'Your decision')
  assert.equal(whoDoesIt({ owner: 'engineer' }), 'Needs an engineer')
  assert.equal(whoDoesIt({}), 'Needs an engineer')
})

test('every improve entry in every profile names a valid owner', () => {
  for (const f of readdirSync('profiles').filter(n => n.endsWith('.json'))) {
    for (const a of JSON.parse(readFileSync(`profiles/${f}`, 'utf8')).areas ?? []) {
      if (a.kind === 'measured' && a.improve) assert.ok(Object.keys(OWNERS).includes(a.improve.owner), `${f}: ${a.id} needs improve.owner to be one of ${Object.keys(OWNERS).join(', ')}`)
    }
  }
})

test('rows keep the owner from the profile, and judged rows go to an engineer', () => {
  const m = { 'x.v': 1 }
  const measured = { id: 'lint', title: 'Lint', kind: 'measured', weight: 1, improve: { action: 'Add a linter.', effort: 'Small', owner: 'assistant' },
    rules: [{ grade: 'A', all: [{ m: 'x.v', op: '>', v: 5 }] }, { grade: 'C', all: [] }], result: { status: 'graded', grade: 'C', capped: [], unverified: [] } }
  const judged = { id: 'arch', title: 'Arch', kind: 'judged', weight: 4, result: { status: 'judged', grade: 'C', actions: [{ action: 'Split the core.', effort: 'Small' }] } }
  const rows = raisingTheGrade([measured, judged], m)
  assert.equal(rows.find(r => r.areaId === 'lint').owner, 'assistant')
  assert.equal(rows.find(r => r.areaId === 'arch').owner, 'engineer')
})

test('nothing is shown when nothing could be graded, and the report carries the section', () => {
  assert.deepEqual(stageSection({ overall: { grade: null }, areas: [] }, []), [])
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {},
    overall: { grade: 'C', gpa: 2, gradedCount: 1, totalCount: 1 }, areas: [area('a', 'C', 3)] })
  assert.match(md, /## Where you are and what is next/)
  assert.match(md, /^# Scorecard: r\r?\n\r?\n## Development Stage: Pilot-ready\r?\n/)
})
