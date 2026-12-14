// Before and after: compares two saved scorecards of the same repository and reports what moved.
// It reads only the two JSON files. Nothing is measured or judged again.
import { SCALE, points } from './lib/grading.mjs'
import { raisingTheGrade } from './improve.mjs'
import { basisFor, fillBasis, gradeCell } from './render.mjs'
import { STAGES, stageOf, whoDoesIt } from './stage.mjs'

const idx = g => SCALE.indexOf(g)
const GRADED = ['graded', 'judged']
const cell = s => String(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
const stepWord = n => `${n} ${n === 1 ? 'step' : 'steps'}`

/** How one area moved. `steps` is positive when the grade went up. */
function compareArea(b, a) {
  if (!b || !a) return { kind: 'not-compared', why: !b ? 'It was not part of the first run.' : 'It is not part of the later run.' }
  if (!GRADED.includes(b.result.status) || !GRADED.includes(a.result.status)) {
    const side = x => (GRADED.includes(x.result.status) ? x.result.grade : gradeCell(x).toLowerCase())
    return { kind: 'not-compared', why: `Before: ${side(b)}. After: ${side(a)}. It needs a grade in both runs to be compared.` }
  }
  const steps = idx(b.result.grade) - idx(a.result.grade)
  const judged = a.kind === 'judged' || b.kind === 'judged'
  if (steps === 0) return { kind: 'same', steps }
  if (judged && Math.abs(steps) === 1) return { kind: 'variation', steps }
  return { kind: steps > 0 ? 'up' : 'down', steps }
}

/** @returns {{ rows: any[], before: any, after: any }} */
export function compareCards(before, after) {
  for (const [name, c] of [['before', before], ['after', after]]) {
    if (c?.kind === 'system' || !Array.isArray(c?.areas)) throw new Error(`The ${name} file is not a repository scorecard. Compare two files made by the repo command.`)
  }
  if (before.meta.repo !== after.meta.repo) throw new Error(`These scorecards are for different repositories (${before.meta.repo} and ${after.meta.repo}).`)
  const ids = [...new Set([...before.areas.map(a => a.id), ...after.areas.map(a => a.id)])]
  const rows = ids.map(id => {
    const b = before.areas.find(a => a.id === id), a = after.areas.find(x => x.id === id)
    return { id, title: (a ?? b).title, weight: (a ?? b).weight ?? 1, b, a, ...compareArea(b, a) }
  })
  return { rows, before, after }
}

const grade = x => (GRADED.includes(x.result.status) ? x.result.grade : gradeCell(x))
const byImportance = (x, y) => y.weight - x.weight || Math.abs(y.steps) - Math.abs(x.steps) || x.title.localeCompare(y.title)

function movedTable(rows, after) {
  const body = rows.map(r => `| ${cell(r.title)} | ${grade(r.b)} to ${grade(r.a)} | ${stepWord(Math.abs(r.steps))} | ${cell(basisFor(r.a, after.metrics, after.collectors))} |`)
  return ['| Area | Grade | Change | What the report says now |', '| --- | --- | --- | --- |', ...body, '']
}

export function renderComparison(before, after, { bar = 'B-', note = '' } = {}) {
  const { rows } = compareCards(before, after)
  const of = k => rows.filter(r => r.kind === k).sort(byImportance)
  const up = of('up'), down = of('down'), variation = of('variation'), same = of('same'), skipped = of('not-compared')
  const sb = stageOf(before.overall, before.areas), sa = stageOf(after.overall, after.areas)
  const stage = sb === null || sa === null ? null
    : sa === sb ? `${STAGES[sa].name} (unchanged)` : `${STAGES[sb].name} to ${STAGES[sa].name}`
  const ob = before.overall, oa = after.overall
  const overall = ob.grade && oa.grade
    ? `Overall: **${ob.grade}** to **${oa.grade}** (weighted average ${ob.gpa} to ${oa.gpa}${points(oa.grade) > points(ob.grade) ? ', up' : points(oa.grade) < points(ob.grade) ? ', down' : ', unchanged'}).`
    : 'Overall: one of the runs has too few graded areas to give an overall grade.'
  const sameRules = before.meta.rubric === after.meta.rubric

  // Steps the first report asked for that are done: measured areas that went up.
  const upIds = new Set(up.map(r => r.id))
  const fillFor = card => (text, id) => fillBasis(text, card.metrics, id, card.collectors)
  const done = raisingTheGrade(before.areas, before.metrics, { bar, fill: fillFor(before) })
    .filter(r => !r.judged && [r, ...(r.also ?? [])].some(x => upIds.has(x.areaId)))
  const open = raisingTheGrade(after.areas, after.metrics, { bar, fill: fillFor(after) }).slice(0, 5)
  const table = rs => ['| Step | Who | Effort |', '| --- | --- | --- |', ...rs.map(r => `| ${cell(r.action)} | ${whoDoesIt(r)} | ${r.effort} |`), '']

  return [
    `# Progress: ${after.meta.repo}`, '',
    ...(stage ? [`## Development Stage: ${stage}`, ''] : []),
    ...(note ? [`> ${note}`, ''] : []),
    `- **First run:** ${before.meta.date}, commit \`${before.meta.head}\`, rules \`${before.meta.rubric}\`.`,
    `- **Later run:** ${after.meta.date}, commit \`${after.meta.head}\`, rules \`${after.meta.rubric}\`.`,
    ...(sameRules ? [] : ['- **The rules changed between the runs,** so some changes below may come from the rules and not from the code.']),
    ...(ob.gradedCount === oa.gradedCount ? [] : [`- **The runs graded different numbers of areas** (${ob.gradedCount} of ${ob.totalCount} first, ${oa.gradedCount} of ${oa.totalCount} later), so the overall grades are not strictly comparable. The area-by-area changes below are.`]),
    '', overall, '',
    `Better: ${up.length}. Worse: ${down.length}. Unchanged: ${same.length}. Within normal variation: ${variation.length}. Not compared: ${skipped.length}.`, '',
    ...(up.length ? ['## What got better', '', ...movedTable(up, after)] : []),
    ...(down.length ? ['## What got worse', '', ...movedTable(down, after)] : []),
    ...(done.length ? ['## Steps from the first report that are done', '', 'These were the suggested steps for the areas that improved.', '', ...table(done)] : []),
    ...(open.length ? ['## Still to do', '', `Areas below ${bar} come first, then the easiest.`, '', ...table(open)] : []),
    ...(variation.length ? ['## Within normal variation', '', `${variation.map(r => `${r.title}: ${grade(r.b)} to ${grade(r.a)}`).join(', ')}. These areas are graded by an LLM, which can differ by one step between runs, so a one-step change is not counted as progress or as a setback.`, ''] : []),
    ...(same.length ? ['## Unchanged', '', same.map(r => `${r.title}: ${grade(r.a)}`).join(', ') + '.', ''] : []),
    ...(skipped.length ? ['## Not compared', '', ...skipped.map(r => `- **${r.title}.** ${r.why}`), ''] : []),
    'Measured areas come from scripts and are repeatable. Judged areas are an LLM\'s opinion, checked for real quotes, and are a draft to review. A step is one notch on the grade scale, such as B to B+. This report only compares the two saved results; it measures nothing again.', ''
  ].join('\n')
}
