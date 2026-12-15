import { readFileSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { COLLECTORS } from './collectors/index.mjs'
import { openRepo } from './lib/repo.mjs'
import { check, gradeArea, overall } from './lib/grading.mjs'
import { contractCollector } from './system.mjs'

export const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const TOOL_VERSION = JSON.parse(readFileSync(path.join(TOOL_ROOT, 'package.json'), 'utf8')).version

export function loadJson(rel) {
  return JSON.parse(readFileSync(path.join(TOOL_ROOT, rel), 'utf8'))
}

/** Several profiles combine: collectors, derived metrics and areas are appended in order. */
export function loadProfiles(names) {
  const parts = names.map(n => {
    const file = `profiles/${n}.json`
    if (!existsSync(path.join(TOOL_ROOT, file))) {
      const available = readdirSync(path.join(TOOL_ROOT, 'profiles')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')).sort()
      throw new Error(`No profile "${n}" (looked for ${file}). Available profiles: ${available.join(', ')}. Other kinds of project are not supported yet: see "What it can grade today" in the README, and ask for yours with a "Support another kind of project" issue.`)
    }
    return loadJson(file)
  })
  const ids = new Set()
  for (const p of parts) for (const a of p.areas) {
    if (ids.has(a.id)) throw new Error(`Area "${a.id}" appears in two profiles`)
    ids.add(a.id)
  }
  return {
    names,
    rubricVersion: parts.map(p => `${p.name}@${p.version}`).join('+'),
    collectors: parts.flatMap(p => p.collectors),
    derived: parts.flatMap(p => p.derived ?? []),
    areas: parts.flatMap(p => p.areas.map(a => ({ ...a, profile: p.name }))),
    fits: parts.flatMap(p => (p.fits ?? []).map(f => ({ ...f, profile: p.name }))),
    skips: parts.flatMap(p => p.skips ?? [])
  }
}

/** Runs every collector of a profile against one repo. Returns raw results plus a flat metrics map. */
/** Stands in for the infrastructure repository when none is given, so its collectors report zeros. */
const NO_REPO = { root: '', base: '', files: [], head: '', name: '', exists: () => false, read: () => '', diskEntries: () => [] }

export function collect(profile, { repoPath, appDir = '', runChecks = false, overrides = {}, exclude = [], infraPath = '' }) {
  const infra = infraPath ? openRepo(infraPath) : null
  const skipGlobs = [...(profile.skips ?? []).map(s => s.glob), ...exclude]
  const repo = openRepo(repoPath, { appDir })
  const rootRepo = appDir ? openRepo(repoPath) : repo
  const results = {}
  const metrics = {}
  for (const entry of profile.collectors) {
    const key = entry.as ?? entry.id
    const impl = COLLECTORS[entry.id]
    if (!impl) throw new Error(`Unknown collector "${entry.id}"`)
    // A collector with `"repo": "infra"` reads the infrastructure repository, when one was given.
    const { repo: target, ...options } = { ...(entry.options ?? {}), ...(overrides[key] ?? {}) }
    const onInfra = target === 'infra'
    // Copied-in or generated code is not the team's code: leave it out of every collector that reads source files.
    if (skipGlobs.length && !onInfra && ['source-size', 'pattern-count'].includes(entry.id) && entry.scope !== 'root' && options.include) options.exclude = [...(options.exclude ?? []), ...skipGlobs]
    const ctx = { repo: onInfra ? (infra ?? NO_REPO) : entry.scope === 'root' ? rootRepo : repo, app: repo, runChecks }
    let r
    try { r = impl.run(ctx, options) } catch (e) { r = { error: e.message } }
    if (r.skipped) results[key] = { status: 'skipped', reason: r.skipped }
    else if (r.error) results[key] = { status: 'error', error: r.error }
    else {
      // `provided` says whether an infrastructure repository was given, so "none found" is not mistaken for "not looked at".
      if (onInfra) r.metrics = { ...r.metrics, provided: infra ? 1 : 0 }
      results[key] = { status: 'ok', metrics: r.metrics, evidence: onInfra && !infra ? [{ note: 'no infrastructure repository was given' }] : (r.evidence ?? []) }
      for (const [k, v] of Object.entries(r.metrics)) metrics[`${key}.${k}`] = v
    }
  }
  for (const d of profile.derived) {
    const [a, b] = d.ratio.map(m => metrics[m])
    if (typeof a === 'number' && typeof b === 'number' && b > 0) metrics[d.name] = Math.round((a / b) * 100) / 100
  }
  return { repo, results, metrics, infra }
}

/**
 * Grades the areas of the profiles that fit the repository. A profile fits when its `fits` conditions do not fail
 * (a condition whose metric was not collected does not fail). The areas of a profile that does not fit are "not
 * graded", with the reason, so that a repository in a language the profile does not know is never graded on nothing.
 */
export function gradeForFit(profile, metrics) {
  const unfit = (profile.fits ?? []).filter(f => check(f, metrics) === false)
  const unfitNames = new Set(unfit.map(f => f.profile))
  const graded = new Map(gradeAll(profile.areas.filter(a => !unfitNames.has(a.profile)), metrics).areas.map(a => [a.id, a]))
  const areas = profile.areas.map(a => graded.get(a.id) ?? { ...a, result: { status: 'not-graded', ruleNote: `Not graded: the ${a.profile} profile does not fit this repository (${unfit.find(f => f.profile === a.profile).why}).` } })
  return { areas, overall: overall(areas), unfit: unfit.map(f => ({ profile: f.profile, why: f.why })) }
}

export function gradeAll(areas, metrics) {
  const graded = areas.map(a => ({ ...a, result: gradeArea(a, metrics) }))
  return { areas: graded, overall: overall(graded) }
}

export function scorecardFor({ repoPath, profileNames, appDir = '', runChecks = false, overrides = {}, exclude = [], infraPath = '', now = new Date() }) {
  const profile = loadProfiles(profileNames)
  const { repo, results, metrics, infra } = collect(profile, { repoPath, appDir, runChecks, overrides, exclude, infraPath })
  const skipped = [...(profile.skips ?? []), ...exclude.map(glob => ({ glob, why: 'skipped with --exclude' }))]
  const { areas, overall: total, unfit } = gradeForFit(profile, metrics)
  return {
    schema: 1,
    kind: 'repo',
    meta: {
      tool: `greenlitcode@${TOOL_VERSION}`,
      rubric: profile.rubricVersion,
      repo: repo.name,
      head: repo.head,
      appDir: appDir || null,
      date: now.toISOString().slice(0, 10),
      checksRun: runChecks,
      ...(skipped.length ? { skipped } : {}),
      ...(unfit.length ? { unfit } : {}),
      ...(infra ? { infra: { name: infra.name, head: infra.head } } : {})
    },
    collectors: results,
    metrics,
    areas,
    overall: total
  }
}

/** A system: several repos, each with its own profile, plus cross-repo checks and areas. */
export function scorecardForSystem({ manifestPath, baseDir, runChecks = false, now = new Date() }) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const repos = {}
  const metrics = {}
  for (const r of manifest.repos) {
    const card = scorecardFor({
      repoPath: path.resolve(baseDir, r.path),
      profileNames: r.profiles,
      appDir: r.appDir ?? '',
      runChecks,
      overrides: r.overrides ?? {},
      now
    })
    repos[r.key] = card
    for (const [k, v] of Object.entries(card.metrics)) metrics[`${r.key}:${k}`] = v
  }
  const opened = Object.fromEntries(manifest.repos.map(r => [r.key, openRepo(path.resolve(baseDir, r.path))]))
  const contract = manifest.contract ? contractCollector(opened, manifest.contract) : null
  if (contract) for (const [k, v] of Object.entries(contract.metrics)) metrics[`contract.${k}`] = v
  const { areas, overall: total } = gradeAll(manifest.areas, metrics)
  return {
    schema: 1,
    kind: 'system',
    meta: { tool: `greenlitcode@${TOOL_VERSION}`, rubric: `${manifest.name}@${manifest.version}`, system: manifest.name, date: now.toISOString().slice(0, 10), checksRun: runChecks },
    repos: Object.fromEntries(Object.entries(repos).map(([k, c]) => [k, { repo: c.meta.repo, head: c.meta.head, overall: c.overall }])),
    contract,
    metrics,
    areas,
    overall: total,
    cards: repos
  }
}
