// Cross-repo checks. First one: does the code in one repo call database names that another repo defines?
import { matcher } from './lib/repo.mjs'

const lineOf = (text, index) => text.slice(0, index).split('\n').length

/**
 * contract: {
 *   provider: { repo, sql: [globs] }            names are read from CREATE FUNCTION / TABLE / VIEW
 *   consumers: [{ repo, include: [globs], exclude: [globs] }]
 *   ignore: [names]                             Supabase built-ins and similar
 *   ci: { repo, pattern }                       does the provider's CI apply or check migrations?
 *   types: { repo, glob }                       generated types shared with consumers
 * }
 * Metrics: providerNames, consumerRefs, unresolved (refs with no definition), ciAppliesMigrations, generatedTypes.
 * This checks names only. It cannot see column or argument changes: that needs a contract test.
 */
/** @returns {{ metrics: Record<string, number>, evidence: Array<{ repo?: string, file?: string, line?: number, note: string }> }} */
export function contractCollector(repos, spec) {
  const provider = repos[spec.provider.repo]
  const defs = new Set()
  const sqlFiles = provider.files.filter(matcher(spec.provider.sql))
  for (const f of sqlFiles) {
    for (const m of provider.read(f).matchAll(/create\s+(?:or\s+replace\s+)?(?:function|table|view)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) {
      defs.add(m[1].toLowerCase())
    }
  }

  const ignore = new Set((spec.ignore ?? []).map(s => s.toLowerCase()))
  const refs = []
  const patterns = [
    /rpc\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/gi,
    /\/rest\/v1\/rpc\/([a-z_][a-z0-9_]*)/gi,
    /\/rest\/v1\/(?!rpc\b)([a-z_][a-z0-9_]*)/gi,
    /\.from\(\s*['"`]([a-z_][a-z0-9_]*)['"`]\s*\)/gi
  ]
  for (const c of spec.consumers) {
    const repo = repos[c.repo]
    for (const f of repo.files.filter(matcher(c.include, c.exclude ?? []))) {
      const text = repo.read(f)
      for (const re of patterns) {
        for (const m of text.matchAll(re)) refs.push({ repo: c.repo, file: f, line: lineOf(text, m.index), name: m[1].toLowerCase() })
      }
    }
  }
  const unique = new Map()
  for (const r of refs) if (!ignore.has(r.name) && !unique.has(`${r.repo}:${r.name}`)) unique.set(`${r.repo}:${r.name}`, r)
  const unresolved = [...unique.values()].filter(r => !defs.has(r.name))

  let ciApplies = 0
  if (spec.ci) {
    const repo = repos[spec.ci.repo]
    const re = new RegExp(spec.ci.pattern, 'i')
    ciApplies = repo.files.filter(f => /^\.github\/workflows\//.test(f)).some(f => re.test(repo.read(f))) ? 1 : 0
  }
  let types = 0
  if (spec.types) types = repos[spec.types.repo].files.some(matcher([spec.types.glob])) ? 1 : 0

  return {
    metrics: {
      providerNames: defs.size,
      consumerRefs: unique.size,
      unresolved: unresolved.length,
      ciAppliesMigrations: ciApplies,
      generatedTypes: types
    },
    evidence: [
      ...unresolved.map(r => ({ repo: r.repo, file: r.file, line: r.line, note: `"${r.name}" is not defined in ${spec.provider.repo}` })),
      { note: `${unique.size} distinct names used across repos, ${defs.size} defined by ${spec.provider.repo}` }
    ]
  }
}
