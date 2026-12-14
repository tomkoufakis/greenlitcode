// "Where you are and what's next": places the project on a three-step path and names what stands between
// it and the next step. Computed from the grades only; the thresholds are this tool's own judgment, not a standard.
import { SCALE } from './lib/grading.mjs'

const idx = g => SCALE.indexOf(g)
const CRITICAL = 3 // an area with weight 3 or more can cause a breach, an outage or blocked change

export const STAGES = [
  { name: 'Prototype', meaning: 'Fine for a demo or a small group who know it is early. Not ready for customers or real data.', overall: null, floor: null },
  { name: 'Pilot-ready', meaning: 'Can run with a limited set of real users, with someone watching. Expect to fix things as you learn.', overall: 'C', floor: 'C-', allowBelow: 1 },
  { name: 'Production-ready', meaning: 'Reasonable to run for customers. Known gaps remain, but none that should stop a launch.', overall: 'B-', floor: 'C' }
]

const graded = a => ['graded', 'judged'].includes(a.result.status)
const critical = areas => areas.filter(a => graded(a) && (a.weight ?? 1) >= CRITICAL)

/**
 * Does the project meet this stage's bar? The overall grade is at or above `overall`, and no more than
 * `allowBelow` critical areas (default none) are below `floor`. An F in a critical area never passes.
 */
function meets(stage, overall, areas) {
  if (!stage.overall) return true
  if (!overall.grade || idx(overall.grade) > idx(stage.overall)) return false
  const below = critical(areas).filter(a => idx(a.result.grade) > idx(stage.floor))
  return below.length <= (stage.allowBelow ?? 0) && !below.some(a => a.result.grade === 'F')
}

/** Highest stage reached, or null when too little was graded to say. */
export function stageOf(overall, areas) {
  if (!overall?.grade) return null
  let at = 0
  for (let i = 1; i < STAGES.length; i++) if (meets(STAGES[i], overall, areas)) at = i; else break
  return at
}

/** The stage's name, or null when too little was graded to say. */
export function stageName(overall, areas) {
  const at = stageOf(overall, areas)
  return at === null ? null : STAGES[at].name
}

export const OWNERS = {
  assistant: 'Ask your AI assistant',
  engineer: 'Needs an engineer',
  you: 'Your decision'
}

/** Who does a step: the profile's `improve.owner`, and an engineer when a profile does not say. */
export function whoDoesIt(row) {
  return OWNERS[row.owner] ?? OWNERS.engineer
}

/** Rows to show: those for the areas blocking the next stage first, otherwise the top of the list. */
function nextRows(rows, blockers) {
  const ids = new Set(blockers.map(a => a.id))
  const blocking = rows.filter(r => ids.has(r.areaId))
  return (blocking.length ? blocking : rows).slice(0, 3)
}

const cell = s => String(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')

/** Markdown lines for the section; empty when nothing was graded. */
export function stageSection(card, rows) {
  const at = stageOf(card.overall, card.areas)
  if (at === null) return []
  const stage = STAGES[at]
  const next = STAGES[at + 1]
  const lines = ['## Where you are and what is next', '', `**${stage.name}.** ${stage.meaning}`, '']
  if (!next) {
    lines.push('There is no higher step on this path. Keep the grades up as the project grows. These are the most useful things to do next:', '')
  } else {
    const blockers = critical(card.areas).filter(a => idx(a.result.grade) > idx(next.floor))
    const overallShort = idx(card.overall.grade) > idx(next.overall)
    const why = [
      ...(blockers.length ? [`${blockers.map(a => `${a.title}: ${a.result.grade}`).join(', ')} ${blockers.length === 1 ? 'is' : 'are'} below ${next.floor}, and a weak spot there can cause a breach, an outage or blocked change`] : []),
      ...(overallShort ? [`the overall grade is ${card.overall.grade}, and ${next.name} needs ${next.overall} or better`] : [])
    ]
    lines.push(`**To reach ${next.name}:** ${why.join('; and ')}.`, '', 'These steps matter most:', '')
    rows = nextRows(rows, blockers)
  }
  if (rows.length) {
    lines.push('| Step | Who | Effort |', '| --- | --- | --- |', ...rows.slice(0, 3).map(r => `| ${cell(r.action)} | ${whoDoesIt(r)} | ${r.effort} |`), '')
    lines.push('"Ask your AI assistant" means a small, well-defined change you can hand to a coding assistant and check yourself. "Needs an engineer" means design judgment or a change that is hard to undo. "Your decision" means the answer depends on what the product is for, so it is a choice before it is work.', '')
  }
  lines.push('The stages are this tool\'s own rule of thumb from the grades below, not an industry standard. A person who knows the product should confirm them.', '')
  return lines
}
