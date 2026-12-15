// Scorecard JSON -> Markdown. Every number in a Basis cell is filled from a metric, never typed.
import { SCALE } from './lib/grading.mjs'
import { raisingTheGrade } from './improve.mjs'
import { stageName, stageSection } from './stage.mjs'
import { LANGUAGE_NAMES } from './collectors/languages.mjs'

const fmt = v => (typeof v === 'number' ? v.toLocaleString('en-US') : String(v))

/**
 * Fills {metric} placeholders. A formatter can follow a bar: {m|yes} gives yes or no, {m|ok} passes or fails
 * for an exit code, {m|pct} adds a percent sign, {m|ratio} shows 0.62 as 62%, {m|noun:one:many} gives "1 one" or "3 many".
 * A metric that was not collected is an error, never a blank.
 */
export function fillBasis(template, metrics, areaId, collectors = {}) {
  // [[ ... ]] is optional: if any metric inside was not collected, the whole segment is left out.
  const withOptional = template.replace(/\[\[(.*?)\]\]/gs, (_, inner) => {
    try { return fillBasis(inner, metrics, areaId, collectors) } catch (e) { if (/not collected/.test(e.message)) return ''; throw e }
  })
  return withOptional.replace(/\{([^}]+)\}/g, (_, inner) => {
    // {@collector:N} lists the first N pieces of evidence of that collector, for example the largest files.
    // {@collector:N|files} lists just the file names.
    if (inner.startsWith('@')) {
      const [spec, style] = inner.slice(1).split('|')
      const [key, count = '3'] = spec.split(':')
      const ev = collectors[key]?.evidence
      if (!ev) throw new Error(`Area "${areaId}": basis uses {${inner}} but that collector has no evidence (not collected)`)
      // {@key:N|files} lists each file once, without the note.
      const picked = style === 'files' ? [...new Set(ev.map(e => e.file).filter(Boolean))].slice(0, Number(count)) : ev.slice(0, Number(count)).map(e => `${e.file ?? ''}${e.note ? ` (${e.note})` : ''}`.trim())
      return picked.join(', ') || 'none'
    }
    const [name, format, ...args] = inner.split('|').flatMap((part, i) => (i === 1 ? part.split(':') : [part]))
    if (!(name in metrics)) throw new Error(`Area "${areaId}": basis uses {${name}} but that metric was not collected`)
    const v = metrics[name]
    switch (format) {
      case undefined: return fmt(v)
      case 'yes': return v > 0 ? 'yes' : 'no'
      // {m|infra}: like yes, but says so when no infrastructure repository was given.
      case 'infra': return metrics['infra.provided'] ? (v > 0 ? 'yes' : 'no') : 'not checked, no infrastructure repository was given'
      case 'ok': return v === 0 ? 'passes' : 'fails'
      case 'pct': return `${Math.round(v * 10) / 10}%`
      case 'ratio': return `${Math.round(v * 100)}%`
      case 'noun': return `${fmt(v)} ${v === 1 ? args[0] : args[1]}`
      default: throw new Error(`Area "${areaId}": unknown format "${format}" in {${inner}}`)
    }
  })
}

const cell = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ')

/** Why a cap could not be checked: the checks were not asked for, or they were run and could not be read. */
function unverifiedNote(metricNames, collectors) {
  const keys = [...new Set(metricNames.map(m => m.split('.')[0]))]
  const reasons = keys.map(k => {
    const c = collectors[k]
    if (!c || (c.status === 'skipped' && c.reason === 'needs --run-checks')) return 'needs --run-checks'
    if (c.status === 'skipped') return c.reason
    if (c.status === 'error') return c.error.length > 140 ? `${c.error.slice(0, 137)}...` : c.error
    return 'it ran, but its result could not be read'
  })
  if (reasons.every(r => r === 'needs --run-checks')) return 'Some checks were not run, so this grade could still be lowered. Add `--run-checks` to include them.'
  return `Some checks could not be run (${keys.map((k, i) => `${k}: ${reasons[i]}`).join('; ')}), so this grade could still be lowered.`
}

export function basisFor(area, metrics, collectors) {
  const r = area.result
  if (r.status === 'graded') {
    let text = fillBasis(r.basis ?? area.basis, metrics, area.id, collectors)
    if (r.capped.length) text += ` Held down by: ${r.capped.join('; ')}.`
    if (r.unverified.length) text += ` ${unverifiedNote(r.unverified, collectors)}`
    return text
  }
  if (r.status === 'not-checked') return 'Not checked: this needs the project\'s own tools (tests, audit, formatter). Add `--run-checks` to run them.'
  if (r.status === 'pending-judgment') return `Judged, not yet run. Question: ${area.question}`
  if (r.status === 'judged') {
    const held = r.capped?.length ? ` Held down by: ${r.capped.join('; ')}.` : ''
    return `${r.rationale}${held} Review details are below.`
  }
  if (r.status === 'disputed') return `Judge runs disagree by more than one grade (${r.runs.join(', ')}). A person needs to decide; see scorecard.json for each run's reasoning.`
  if (r.status === 'judge-failed') return `The judge did not produce enough verified answers: ${r.reason}.`
  return r.ruleNote ?? 'Not graded.'
}

export const gradeCell = area => ({
  graded: area.result.grade,
  judged: `${area.result.grade} (judged)`,
  disputed: 'Disputed',
  'judge-failed': 'Not graded',
  'not-checked': 'Not checked',
  'pending-judgment': 'Pending',
  'not-graded': 'Not graded'
})[area.result.status]

function areaTable(areas, metrics, collectors = {}) {
  const rows = areas.map(a => `| ${cell(a.title)} | ${gradeCell(a)} | ${cell(basisFor(a, metrics, collectors))} |`)
  return ['| Area | Grade | Basis |', '| --- | --- | --- |', ...rows].join('\n')
}

function overallLine(o, unfit = false) {
  if (!o.grade && unfit) return 'Overall: not graded, because the profile does not fit this repository.'
  if (!o.grade) return `Overall: not graded. Only ${o.gradedCount} of ${o.totalCount} areas could be graded, and an overall grade needs at least half.`
  const held = o.cappedBy ? ` It cannot be more than about one letter above the weakest critical area, ${o.cappedBy.title}, graded ${o.cappedBy.grade}, so it is held at ${o.grade}.` : ''
  return `Overall: **${o.grade}** (weighted average ${o.gpa}; areas that could cause a breach, an outage or blocked change count three times, hygiene areas once).${held} Graded ${o.gradedCount} of ${o.totalCount} areas.`
}

/** The signal: areas under the team's bar, worst first. */
function belowBar(areas, bar) {
  const idx = g => SCALE.indexOf(g)
  const rows = areas.filter(a => ['graded', 'judged'].includes(a.result.status) && idx(a.result.grade) > idx(bar))
    .sort((x, y) => idx(y.result.grade) - idx(x.result.grade) || (y.weight ?? 1) - (x.weight ?? 1))
  return rows.length ? `**Below ${bar}:** ${rows.map(a => `${a.title}: ${a.result.grade}`).join(', ')}.` : `**Nothing is below ${bar}.**`
}

function collectorNotes(collectors) {
  const lines = []
  for (const [key, c] of Object.entries(collectors)) {
    if (c.status === 'skipped') lines.push(`- \`${key}\`: skipped, ${c.reason}`)
    if (c.status === 'error') lines.push(`- \`${key}\`: failed, ${c.error}`)
  }
  return lines.length ? ['## Collectors that did not report', '', ...lines, ''] : []
}

const has = (metrics, ...names) => names.every(n => typeof metrics[n] === 'number')
const n = v => v.toLocaleString('en-US')

/** "141 files, 17,156 lines" style counts, for whichever collectors this profile ran. */
function sourceCounts(m) {
  const parts = []
  if (has(m, 'size.files', 'size.lines')) parts.push(`${n(m['size.files'])} source files, ${n(m['size.lines'])} lines (tests excluded)`)
  if (has(m, 'testsize.files')) parts.push(`${n(m['testsize.files'])} test files`)
  if (has(m, 'structure.tfFiles', 'structure.tfLines', 'structure.resources')) parts.push(`${n(m['structure.tfFiles'])} Terraform files, ${n(m['structure.tfLines'])} lines, ${n(m['structure.resources'])} resources`)
  if (has(m, 'lambdas.lambdas', 'lambdas.lambdaLines')) parts.push(`${n(m['lambdas.lambdas'])} Lambda functions, ${n(m['lambdas.lambdaLines'])} lines`)
  if (has(m, 'db.tables', 'db.functions')) parts.push(`${n(m['db.tables'])} database tables, ${n(m['db.functions'])} database functions`)
  return parts.join('; ')
}

const named = areas => areas.map(a => `${a.title}: ${a.result.grade}`).join(', ')

/** Best and worst graded areas, in words. Computed from the grades, never written by hand. */
function summary(areas) {
  const graded = areas.filter(a => a.result.status === 'graded' || a.result.status === 'judged')
    .sort((a, b) => SCALE.indexOf(a.result.grade) - SCALE.indexOf(b.result.grade))
  if (graded.length < 4) return ''
  const top = graded.slice(0, 2), bottom = graded.slice(-2).reverse()
  return `Strongest: ${named(top)}. Weakest: ${named(bottom)}.`
}

function raisingTable(rows, bar) {
  if (!rows.length) return []
  const body = rows.slice(0, 12).map((r, i) => `| ${i + 1} | ${cell(r.action)} | ${cell([r, ...(r.also ?? [])].map(x => x.judged ? `${x.area}, judged ${x.from}` : `${x.area} ${x.from} to ${x.to}`).join('; '))} | ${r.effort} |`)
  return ['## Raising the grade', '',
    `Areas below ${bar} come first, heaviest first, because they cost most to fix late. Then the rest, easiest first. Measured rows name the next grade up; judged rows come from the review.`, '',
    '| # | Action | Lifts | Effort |', '| --- | --- | --- | --- |', ...body, '']
}

const CUTOFFS = {
  reference: 'From the reference.',
  partly: 'The practice is from the reference. The cut-offs between grades are this tool\'s.',
  tool: 'This tool\'s own checklist. No published standard found.'
}

/** Where each area's rules come from: published references, or the tool's own heuristic. */
function sourcesTable(areas) {
  const rows = areas.filter(a => a.source).map(a => {
    const refs = a.source.references.map(r => `[${r.name}](${r.url})`).join('; ') || 'None'
    const note = a.source.note ? ` ${a.source.note}` : ''
    const label = a.source.thresholds === 'tool' && a.source.references.length ? 'The cut-offs are this tool\'s own.' : CUTOFFS[a.source.thresholds]
    return `| ${cell(a.title)} | ${cell(refs)} | ${cell(`${label}${note}`)} |`
  })
  if (!rows.length) return []
  return ['## Where the rules come from', '',
    'A reference supports a practice. It does not set this tool\'s grade cut-offs unless it says so below.', '',
    '| Area | Reference | Cut-offs |', '| --- | --- | --- |', ...rows, '']
}

const GRADE_KEY = 'How to read the grades: A would run in production as it is. B is sound, with known gaps. C works but will hurt as the team or the load grows. D is a risk now. A plus or minus sits between two letters.'

/** One sentence on what holds the grade down: the heaviest areas under the bar, from the data. */
function whyThisGrade(areas, bar) {
  const idx = g => SCALE.indexOf(g)
  const under = areas.filter(a => ['graded', 'judged'].includes(a.result.status) && idx(a.result.grade) > idx(bar))
    .sort((x, y) => (y.weight ?? 1) * (idx(y.result.grade) - idx(bar)) - (x.weight ?? 1) * (idx(x.result.grade) - idx(bar)))
  if (!under.length) return ''
  return `Held down mainly by ${under.slice(0, 3).map(a => `${a.title}: ${a.result.grade}`).join(', ')}, the heaviest areas under ${bar}.`
}

/** One table per group of areas, in the order the groups first appear. */
function groupedTables(areas, metrics, collectors) {
  const groups = new Map()
  for (const a of areas) { const g = a.group ?? 'Other areas'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(a) }
  return [...groups].flatMap(([name, list]) => [`## ${name}`, '', areaTable(list, metrics, collectors), ''])
}

/** What the judge saw and said, one block per judged area, kept out of the table so the table stays readable. */
function judgedDetails(areas) {
  const judged = areas.filter(a => a.result.status === 'judged')
  if (!judged.length) return []
  const lines = ['## How the judged areas were reviewed', '',
    'These grades are an LLM\'s opinion from limited excerpts. Every quote below was checked against the code it was shown.', '']
  for (const a of judged) {
    const r = a.result
    const runs = r.runs.length === 1 ? `one run, ${r.runs[0]}, so no consistency check` : `${r.runs.length} runs: ${r.runs.join(', ')}`
    lines.push(`**${a.title}: ${r.grade}.** ${runs}; confidence ${r.confidence}.`, '')
    for (const f of r.findings) lines.push(`- \`${f.file}:${f.line}\`: ${f.claim}`)
    if (r.missing?.length) lines.push('', `Not shown to the judge: ${r.missing.join('; ')}.`)
    lines.push('')
  }
  return lines
}

/** What the repository's code files are written in, in words, from the `lang` metrics. */
function languageSentence(metrics) {
  const total = metrics['lang.total']
  if (typeof total !== 'number') return ''
  if (!total) return 'No code files were found in it.'
  const [family, n] = Object.keys(LANGUAGE_NAMES).map(f => [f, metrics[`lang.${f}`] ?? 0]).sort((a, b) => b[1] - a[1])[0]
  return `The code files in it are mostly ${LANGUAGE_NAMES[family]} (${n} of ${total}).`
}

/** Said when a profile does not fit the repository, so nothing is graded on code it does not understand. */
function unfitBlock(card) {
  const unfit = card.meta.unfit ?? []
  if (!unfit.length) return []
  const all = !card.overall.grade
  return ['## Not graded: the profile does not fit this repository', '',
    ...unfit.map(u => `The \`${u.profile}\` profile cannot grade it: ${u.why}.`),
    languageSentence(card.metrics),
    '',
    all ? 'Nothing was graded and no development stage is given. Grading code a profile does not understand would produce a grade that means nothing, so the tool does not.'
      : 'The areas of that profile are marked not graded. The rest of the report covers the profiles that fit.',
    '',
    'Supported today: React and Vite web apps, Node.js APIs and tools, Supabase migrations, and Terraform on AWS. To ask for another kind of project, open a "Support another kind of project" issue (see "What it can grade today" in the README).', '']
}

export function renderRepo(card, { bar = 'B-' } = {}) {
  const m = card.meta
  const notChecked = card.areas.filter(a => a.result.status === 'not-checked').map(a => a.title)
  const pending = card.areas.filter(a => ['pending-judgment', 'judge-failed'].includes(a.result.status)).map(a => a.title)
  const disputed = card.areas.filter(a => a.result.status === 'disputed').map(a => a.title)
  const counts = sourceCounts(card.metrics)
  const sum = summary(card.areas)
  const rows = raisingTheGrade(card.areas, card.metrics, { bar, fill: (text, id) => fillBasis(text, card.metrics, id, card.collectors) })
  const intro = [
    `State of \`${m.head}\`, ${m.date}. Rubric \`${m.rubric}\`, ${m.tool}.`, '',
    `- **Read from the repository:** file sizes, patterns in the code, CI and infrastructure configuration. Only files tracked by git are read.`,
    `- **Project tooling (tests, type check, audit):** ${m.checksRun ? 'run on this machine.' : 'not run. Add `--run-checks` to include it.'}`,
    ...(notChecked.length ? [`- **Not checked:** ${notChecked.join(', ')}.`] : []),
    ...(pending.length ? [`- **Judged areas without a grade:** ${pending.join(', ')}. See the judge section of docs/COMMAND-LINE.md.`] : []),
    ...(disputed.length ? [`- **Judge runs disagree, a person needs to decide:** ${disputed.join(', ')}.`] : []),
    ...(counts ? [`- **Source counts:** ${counts}.`] : []),
    ...(m.infra ? [`- **Infrastructure repository read:** \`${m.infra.name}\` at \`${m.infra.head}\`, for protections that live outside the code (rate limits, alarms, tracing, separate environments). Whether each one is switched on in every environment is not checked.`] : card.collectors?.infra ? ['- **No infrastructure repository was given,** so protections that live there (rate limits, alarms, tracing, separate environments) are not credited. Add `--infra <folder>` to include one.'] : []),
    ...(m.skipped?.length ? [`- **Not counted as the team's code:** ${m.skipped.map(s => `\`${s.glob}\` (${s.why})`).join(', ')}.`] : []),
    ...(card.judging ? [`- **Judged areas:** graded ${card.judging.model && card.judging.model !== 'recorded' ? `by ${card.judging.model}` : 'from recorded answers'}${card.judging.meta?.by ? ` (${card.judging.meta.by})` : ''}, ${card.judging.repeats === 1 ? 'one run per area, so there is no consistency check' : `${card.judging.repeats} runs per area`}.`] : [])
  ]
  return [
    `# Scorecard: ${m.repo}${m.appDir ? ` (${m.appDir})` : ''}`,
    '',
    ...(stageName(card.overall, card.areas) ? [`## Development Stage: ${stageName(card.overall, card.areas)}`, ''] : []),
    ...unfitBlock(card),
    ...intro,
    '',
    overallLine(card.overall, !!m.unfit),
    '',
    ...(card.overall.grade ? [belowBar(card.areas, bar)] : []),
    ...(card.overall.grade && whyThisGrade(card.areas, bar) ? ['', whyThisGrade(card.areas, bar)] : []),
    ...(sum ? ['', sum] : []),
    '',
    ...stageSection(card, rows),
    GRADE_KEY,
    '',
    '',
    ...groupedTables(card.areas, card.metrics, card.collectors),
    ...judgedDetails(card.areas),
    ...raisingTable(rows, bar),
    ...sourcesTable(card.areas),
    ...collectorNotes(card.collectors),
    'Every number above comes from a measurement; the evidence for each is in the `.scorecard.json` file next to this report.',
    ''
  ].join('\n')
}

export function renderSystem(card) {
  const m = card.meta
  const repoRows = Object.entries(card.repos).map(([k, r]) => `| ${k} | ${r.repo} | \`${r.head}\` | ${r.overall.grade ?? 'Not graded'} |`)
  const evidence = card.contract?.evidence ?? []
  return [
    `# System scorecard: ${m.system}`,
    '',
    `${m.date}. Rubric \`${m.rubric}\`, ${m.tool}. Checks that run project tooling: ${m.checksRun ? 'run' : 'not run'}.`,
    '',
    overallLine(card.overall),
    '',
    '| Key | Repo | Commit | Repo grade |', '| --- | --- | --- | --- |', ...repoRows,
    '',
    '## Cross-repo areas',
    '',
    areaTable(card.areas, card.metrics),
    '',
    '## Cross-repo evidence',
    '',
    ...evidence.slice(0, 30).map(e => `- ${[e.file && `\`${e.repo ? e.repo + ':' : ''}${e.file}${e.line ? ':' + e.line : ''}\``, e.note].filter(Boolean).join(' ')}`),
    ''
  ].join('\n')
}
