// "Raising the grade": for each graded area below its best rule, what the next better rule needs.
// The conditions come from the rubric itself, so the list changes when the rubric does. The wording
// and effort come from the profile's `improve` entry.
import { SCALE, check, firstRuleIndex } from './lib/grading.mjs'

const EFFORT = { Small: 1, Medium: 2, Large: 3 }
const OPS = { '==': 'is', '!=': 'is not', '<': 'below', '<=': 'at most', '>': 'above', '>=': 'at least' }
const describe = (c, metrics) => `${c.m} ${OPS[c.op]} ${c.v} (now ${metrics[c.m]})`

/** Conditions of the rule one step above the one that matched, that do not hold yet. */
export function unmetForNext(area, metrics) {
  const at = firstRuleIndex(area, metrics)
  if (at <= 0) return null
  const target = area.rules[at - 1]
  const failing = (target.all ?? []).filter(c => check(c, metrics) !== true)
  const unmet = failing.map(c => describe(c, metrics))
  if (target.any && !target.any.some(c => check(c, metrics) === true)) unmet.push(`one of: ${target.any.map(c => describe(c, metrics)).join('; ')}`)
  // The step is the rule's own `action`, or the `action` of each condition that does not hold yet.
  const action = target.action ?? (!target.any && failing.length && failing.every(c => c.action) ? failing.map(c => c.action).join(' ') : null)
  return { from: area.rules[at].grade, to: target.grade, unmet, ...(action ? { action } : {}) }
}

/**
 * Rows for the report, easiest first, then largest lift. A grade held down by a cap (for example a high
 * advisory in a production dependency) is raised by removing the cap first, so that is listed as the need.
 */
export function raisingTheGrade(areas, metrics, { bar = 'B-', fill = null } = {}) {
  const rows = []
  // Steps may name evidence, for example the largest files. Without the evidence, the optional parts are left out.
  const say = (text, id) => {
    if (!fill) return text
    try { return fill(text, id) } catch { return text.replace(/\[\[.*?\]\]/gs, '').replace(/\{[^}]*\}/g, '').replace(/\s+([,.])/g, '$1') }
  }
  for (const a of areas) {
    const r = a.result
    if (a.kind === 'judged' && r.status === 'judged') {
      for (const x of r.actions ?? []) rows.push({ areaId: a.id, area: a.title, weight: a.weight ?? 1, from: r.grade, to: null, judged: true, action: x.action, effort: x.effort, owner: 'engineer', needs: [], lift: 1 })
      continue
    }
    if (a.kind !== 'measured' || r.status !== 'graded') continue
    const next = unmetForNext(a, metrics)
    const capped = r.capped?.length > 0
    if (!next && !capped) continue
    const from = r.grade
    const to = capped ? SCALE[Math.max(0, SCALE.indexOf(from) - 1)] : (SCALE.indexOf(next.to) < SCALE.indexOf(from) ? next.to : SCALE[Math.max(0, SCALE.indexOf(from) - 1)])
    rows.push({
      areaId: a.id,
      area: a.title,
      weight: a.weight ?? 1,
      from,
      to,
      action: say((!capped && next?.action) || a.improve?.action || `Meet: ${(next?.unmet ?? []).join('; ')}`, a.id),
      effort: a.improve?.effort ?? 'Medium',
      owner: a.improve?.owner ?? 'engineer',
      needs: [...(capped ? r.capped.map(c => `remove the cap: ${c}`) : []), ...(next?.unmet ?? [])],
      lift: SCALE.indexOf(from) - SCALE.indexOf(to)
    })
  }
  // Areas under the team's bar come first, heaviest first (those cost most to fix late), then easiest first.
  const under = r => SCALE.indexOf(r.from) > SCALE.indexOf(bar)
  const sorted = rows.sort((x, y) => Number(under(y)) - Number(under(x)) || (under(x) ? y.weight - x.weight : 0) || (EFFORT[x.effort] ?? 2) - (EFFORT[y.effort] ?? 2) || y.lift - x.lift || x.area.localeCompare(y.area))
  return mergeSimilar(sorted)
}

const words = text => new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2))
export const similarity = (a, b) => {
  const x = words(a), y = words(b)
  const shared = [...x].filter(w => y.has(w)).length
  return shared / (x.size + y.size - shared || 1)
}

/** Two areas often ask for the same step in different words. Keep the first, and list every area it would lift. */
export function mergeSimilar(rows, threshold = 0.6) {
  const kept = []
  for (const r of rows) {
    const twin = kept.find(k => similarity(k.action, r.action) >= threshold)
    if (twin) twin.also.push(r)
    else kept.push({ ...r, also: [] })
  }
  return kept
}
