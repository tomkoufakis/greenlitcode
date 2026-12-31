// Runs the judge over the "judged" areas of a repo scorecard.
// Plan (what would be sent) -> request (prompt + schema) -> N verified runs -> one result per area.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { openRepo } from '../lib/repo.mjs'
import { plainName } from '../lib/names.mjs'
import { SCALE, check, overall } from '../lib/grading.mjs'
import { TOOL_ROOT } from '../run.mjs'
import { buildBundle, numbered } from './evidence.mjs'
import { answerSchema, verifyAnswer } from './answer.mjs'

export const DEFAULT_REPEATS = 3
// Runs that disagree by more than this many grade steps are not averaged: a person decides.
export const MAX_SPREAD = 1

const read = rel => readFileSync(path.join(TOOL_ROOT, rel), 'utf8')
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 12)
const stepOf = g => SCALE.indexOf(g)

export function loadPrompt(area) {
  const file = `prompts/judge/${plainName(area.prompt, `Area "${area.id}": prompt name`)}.md`
  if (!existsSync(path.join(TOOL_ROOT, file))) throw new Error(`Area "${area.id}": prompt file ${file} not found`)
  return { file, system: read('prompts/judge/_system.md'), brief: read(file) }
}

function userMessage(brief, metrics, bundle) {
  const facts = Object.entries(metrics).map(([k, v]) => `${k}: ${v}`).join('\n')
  const excerpts = bundle.items.map(i =>
    `<excerpt id="${i.id}" file="${i.file}" lines="${i.startLine}-${i.endLine}"${i.truncated ? ' truncated="true"' : ''}>\n${numbered(i)}\n</excerpt>`
  ).join('\n')
  return [
    '<area_brief>', brief.trim(), '</area_brief>', '',
    '<measured_facts>', facts, '</measured_facts>', '',
    '<evidence>', excerpts || '(no evidence files matched)', '</evidence>'
  ].join('\n')
}

/** Everything a judged area needs, without calling anything. */
export function planJudging(card, { repoPath, appDir = '', infraPath = '' }) {
  const repo = openRepo(repoPath, { appDir })
  const infraRepo = infraPath ? openRepo(infraPath) : null
  const rootRepo = appDir ? openRepo(repoPath) : repo
  const plan = []
  for (const area of card.areas) {
    if (area.kind !== 'judged') continue
    if (area.result?.status === 'not-graded') { plan.push({ area, skipped: 'the profile does not fit this repository' }); continue }
    if (!area.prompt || !area.evidence) { plan.push({ area, skipped: 'no prompt or evidence set in the profile' }); continue }
    plainName(area.id, 'Area id') // also names the file in a prompt pack
    const { file: promptFile, system, brief } = loadPrompt(area)
    const bundle = buildBundle(area.evidence, { repo, rootRepo, infraRepo })
    const schema = answerSchema(bundle.items.map(i => i.id))
    const user = userMessage(brief, card.metrics, bundle)
    plan.push({
      area, bundle, promptFile, request: { system, user, schema },
      facts: card.metrics,
      promptHash: hash(system + brief + JSON.stringify(answerSchema(['E1']))),
      approxTokens: Math.round((system.length + user.length) / 4)
    })
  }
  return plan
}

export function describePlan(plan, repeats = DEFAULT_REPEATS) {
  const lines = []
  for (const p of plan) {
    if (p.skipped) { lines.push(`- ${p.area.id}: skipped, ${p.skipped}`); continue }
    lines.push(`- ${p.area.id}: ${p.bundle.items.length} excerpts (${p.bundle.chars.toLocaleString('en-US')} characters, about ${p.approxTokens.toLocaleString('en-US')} input tokens) x ${repeats} runs`)
    lines.push(`    prompt: ${p.promptFile}`)
    for (const i of p.bundle.items) lines.push(`    ${i.id} ${i.file}${i.truncated ? ' (truncated)' : ''}`)
    for (const o of p.bundle.omitted) lines.push(`    not sent: ${o}`)
  }
  return lines
}

/** Writes each area's full prompt and schema to a folder, to paste into Claude Code or another client by hand. */
export function writePromptPack(plan, dir) {
  mkdirSync(dir, { recursive: true })
  const written = []
  for (const p of plan.filter(x => !x.skipped)) {
    const file = path.join(dir, `${p.area.id}.md`)
    writeFileSync(file, [
      `# Judge request: ${p.area.id}`, '',
      'Paste the System and User sections to the model, with the JSON schema as the required output format. Save its answers as',
      `{ "${p.area.id}": [ <answer>, <answer>, <answer> ] } and run: node src/cli.mjs judge --answers <file> ...`, '',
      '## System', '', p.request.system.trim(), '',
      '## User', '', p.request.user, '',
      '## JSON schema', '', '```json', JSON.stringify(p.request.schema, null, 2), '```', ''
    ].join('\n'))
    written.push(file)
  }
  return written
}

/** Median grade of valid runs, ties toward the worse grade; disputed when runs differ by more than MAX_SPREAD. */
export function aggregate(runs) {
  const sorted = [...runs].sort((a, b) => stepOf(a.answer.grade) - stepOf(b.answer.grade))
  const spread = stepOf(sorted.at(-1).answer.grade) - stepOf(sorted[0].answer.grade)
  const pick = sorted[Math.floor(sorted.length / 2)]
  return { spread, pick, grades: sorted.map(r => r.answer.grade) }
}

async function oneRun({ provider, plan, attempt = 1, feedback = '' }) {
  const user = feedback ? `${plan.request.user}\n\nYour previous answer was rejected for these reasons. Answer again and fix them:\n${feedback}` : plan.request.user
  return provider({ system: plan.request.system, user, schema: plan.request.schema, area: plan.area, attempt })
}

/** @returns {Promise<any>} The area's result: judged, disputed or judge-failed. */
export async function judgeArea(plan, { provider, repeats = DEFAULT_REPEATS, minValid = Math.min(2, repeats) }) {
  const valid = []
  const discarded = []
  const usage = []
  for (let n = 0; n < repeats; n++) {
    let outcome = null
    let feedback = ''
    for (let attempt = 1; attempt <= 2 && !outcome; attempt++) {
      let res
      try { res = await oneRun({ provider, plan, attempt, feedback }) } catch (e) { discarded.push(e.message); feedback = `the request failed: ${e.message}`; continue }
      if (res.meta?.usage) usage.push(res.meta.usage)
      const v = verifyAnswer(res.answer, plan.bundle.items, { facts: plan.facts })
      if (v.problems.length) { discarded.push(...v.problems); feedback = v.problems.map(p => `- ${p}`).join('\n') } else outcome = { answer: res.answer, findings: v.findings, meta: res.meta }
    }
    if (outcome) valid.push(outcome)
  }
  const base = { promptHash: plan.promptHash, evidence: plan.bundle.items.map(i => `${i.file}${i.truncated ? ' (truncated)' : ''}`), discarded }
  if (valid.length < minValid) return { ...base, status: 'judge-failed', reason: `only ${valid.length} of ${repeats} runs gave a verified answer` }
  const { spread, pick, grades } = aggregate(valid)
  if (spread > MAX_SPREAD) return { ...base, status: 'disputed', runs: grades, spread }
  return {
    ...base, status: 'judged', grade: pick.answer.grade, runs: grades, spread,
    confidence: pick.answer.confidence, rationale: pick.answer.rationale,
    findings: pick.findings, actions: pick.answer.actions ?? [], missing: pick.answer.missing_evidence, model: pick.meta?.model ?? null
  }
}

/** Measured facts can only lower a judged grade, never raise it. */
function applyCaps(area, result, metrics) {
  if (result.status !== 'judged') return result
  const capped = []
  let grade = result.grade
  for (const cap of area.caps ?? []) {
    if (check(cap.when, metrics) === true && stepOf(grade) < stepOf(cap.max)) { capped.push(cap.why ?? `${cap.when.m} ${cap.when.op} ${cap.when.v}`); grade = cap.max }
  }
  return { ...result, grade, capped }
}

/** Returns a copy of the card with judged areas filled in. The input card is not changed. */
export async function judgeCard(card, { plan, provider, repeats = DEFAULT_REPEATS, model = null, meta = null }) {
  const out = structuredClone(card)
  const hashes = {}
  for (const p of plan) {
    if (p.skipped) continue
    const target = out.areas.find(a => a.id === p.area.id)
    target.result = applyCaps(target, await judgeArea(p, { provider, repeats }), card.metrics)
    hashes[p.area.id] = p.promptHash
  }
  out.judging = { model, repeats, promptHashes: hashes, ...(meta ? { meta } : {}) }
  out.overall = overall(out.areas)
  return out
}
