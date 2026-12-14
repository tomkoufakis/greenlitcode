// Grade scale and rule evaluation. No eval(): rules are plain data.
//
// A rule is { grade, all?: [cond], any?: [cond], note? }. A cond is
// { m: "namespace.metric", op, v }. Caps are { when: cond, max, why? } and only
// lower a grade. Grade "N/A" means the area is deliberately not graded.

export const SCALE = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F']
const POINTS = { A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, D: 1, F: 0 }

export const points = grade => POINTS[grade]

export function letter(gpa) {
  for (const g of SCALE) if (gpa >= POINTS[g] - 0.15) return g
  return 'F'
}

const OPS = {
  '==': (a, b) => a === b, '!=': (a, b) => a !== b,
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b
}

const has = v => v !== undefined && v !== null

/** True, false, or null when the metric was not collected. */
export function check(cond, metrics) {
  if (!(cond.op in OPS)) throw new Error(`Unknown operator "${cond.op}" in ${JSON.stringify(cond)}`)
  const value = metrics[cond.m]
  if (!has(value)) return null
  return OPS[cond.op](value, cond.v)
}

/** Metric names the rules depend on. A cap's metric is optional: see gradeArea. */
export function ruleMetrics(area) {
  const names = new Set()
  for (const r of area.rules ?? []) for (const c of [...(r.all ?? []), ...(r.any ?? [])]) names.add(c.m)
  return [...names]
}

export const ruleHolds = (r, metrics) =>
  (r.all ?? []).every(c => check(c, metrics) === true) &&
  (!r.any || r.any.some(c => check(c, metrics) === true))

/**
 * true, false, or null when the rule cannot be decided because a metric is missing. A rule with one false
 * condition is false even if another metric is missing: the missing one could not change that.
 */
export function ruleVerdict(r, metrics) {
  const all = (r.all ?? []).map(c => check(c, metrics))
  const any = r.any ? r.any.map(c => check(c, metrics)) : null
  if (all.includes(false) || (any && !any.includes(true) && !any.includes(null))) return false
  if (all.includes(null) || (any && !any.includes(true))) return null
  return true
}

/** Index of the first rule that holds, or -1. Rules are ordered best grade first. */
export const firstRuleIndex = (area, metrics) => (area.rules ?? []).findIndex(r => ruleHolds(r, metrics))

/**
 * First rule that holds wins; caps then lower the result.
 * - A rule metric that was not collected makes the area "not-checked": it is never graded on partial data.
 * - A cap metric that was not collected cannot lower the grade, so it is listed under `unverified`
 *   and the report says the grade has not been tested against it.
 */
export function gradeArea(area, metrics) {
  if (area.kind === 'judged') return { status: 'pending-judgment' }
  // Rules are read best grade first. The first rule that holds sets the grade. If a rule can neither hold nor
  // fail because a metric was not collected, the area is not graded on partial data.
  let rule = null
  for (const r of area.rules) {
    const verdict = ruleVerdict(r, metrics)
    if (verdict === true) { rule = r; break }
    if (verdict === null) {
      const missing = [...(r.all ?? []), ...(r.any ?? [])].map(c => c.m).filter(m => !has(metrics[m]))
      return { status: 'not-checked', missing: [...new Set(missing)] }
    }
  }
  if (!rule) throw new Error(`Area "${area.id}" has no rule that matches; end the rules with a catch-all`)
  if (rule.grade === 'N/A') return { status: 'not-graded', ruleNote: rule.note ?? null }
  let grade = rule.grade
  const capped = []
  const unverified = []
  for (const cap of area.caps ?? []) {
    const hit = check(cap.when, metrics)
    if (hit === null) unverified.push(cap.when.m)
    else if (hit && SCALE.indexOf(grade) < SCALE.indexOf(cap.max)) {
      capped.push(cap.why ?? `${cap.when.m} ${cap.when.op} ${cap.when.v}`)
      grade = cap.max
    }
  }
  return { status: 'graded', grade, ruleNote: rule.note ?? null, basis: rule.basis ?? null, capped, unverified }
}

// An overall grade from a minority of the areas would mislead, so it needs at least this share graded.
export const MIN_GRADED_SHARE = 0.5
// An area with at least this weight is critical: a breach, an outage or blocked change if it is weak.
export const CRITICAL_WEIGHT = 3
// The overall may not be better than the weakest critical area by more than this many steps on the scale (three is about one letter).
export const FLOOR_STEPS = 3

const gradeOf = a => (a.result.status === 'graded' || a.result.status === 'judged' ? a.result.grade : null)

/**
 * Weighted grade-point average of the areas that have a grade, held down by the weakest critical area.
 * Areas that are not checked or not graded are left out of the average and reported as coverage, never as good.
 */
export function overall(areas) {
  const graded = areas.filter(a => gradeOf(a))
  const base = { gradedCount: graded.length, totalCount: areas.length }
  if (graded.length / areas.length < MIN_GRADED_SHARE) return { ...base, grade: null, gpa: null, cappedBy: null }
  const weight = a => a.weight ?? 1
  const total = graded.reduce((s, a) => s + weight(a), 0)
  const gpa = graded.reduce((s, a) => s + POINTS[gradeOf(a)] * weight(a), 0) / total
  let grade = letter(gpa)
  let cappedBy = null
  const critical = graded.filter(a => weight(a) >= CRITICAL_WEIGHT)
  if (critical.length) {
    const weakest = critical.reduce((w, a) => (SCALE.indexOf(gradeOf(a)) > SCALE.indexOf(gradeOf(w)) ? a : w))
    const floor = SCALE[Math.max(0, SCALE.indexOf(gradeOf(weakest)) - FLOOR_STEPS)]
    if (SCALE.indexOf(grade) < SCALE.indexOf(floor)) { grade = floor; cappedBy = { id: weakest.id, title: weakest.title, grade: gradeOf(weakest) } }
  }
  return { ...base, grade, gpa: Math.round(gpa * 100) / 100, cappedBy }
}
