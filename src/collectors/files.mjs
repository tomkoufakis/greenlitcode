// Collectors that read tracked files: sizes, pattern counts, presence checks.
import { spawnSync } from 'node:child_process'
import { countLines, matcher } from '../lib/repo.mjs'

const EVIDENCE_LIMIT = 25

/**
 * Replaces the text of JavaScript-style comments with spaces, keeping line breaks, so a comment that mentions a
 * pattern is not counted and line numbers stay right. A `//` right after `:` (a URL) or a quote is left alone.
 */
export const blankComments = text => text
  .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, lead) => lead + ' '.repeat(m.length - lead.length))

/**
 * Files, lines, and files over the size limits.
 * options: include, exclude (globs), hard, soft (line limits).
 * The limits are rubric settings, stated in the profile, not defaults.
 */
export const sourceSize = {
  id: 'source-size',
  run({ repo }, { include = ['**'], exclude = [], hard, soft }) {
    if (hard === undefined || soft === undefined) throw new Error('source-size needs "hard" and "soft" line limits')
    const keep = matcher(include, exclude)
    const sized = repo.files.filter(keep).map(file => ({ file, lines: countLines(repo.read(file)) }))
    const overHard = sized.filter(f => f.lines > hard).sort((a, b) => b.lines - a.lines)
    const overSoft = sized.filter(f => f.lines > soft && f.lines <= hard).sort((a, b) => b.lines - a.lines)
    return {
      metrics: {
        files: sized.length,
        lines: sized.reduce((s, f) => s + f.lines, 0),
        overHard: overHard.length,
        overSoftOnly: overSoft.length,
        hardLimit: hard,
        softLimit: soft
      },
      evidence: [...overHard, ...overSoft].slice(0, EVIDENCE_LIMIT).map(f => ({ file: f.file, note: `${f.lines} lines` }))
    }
  }
}

const RUNNER = '(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?'
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The scripts of a repository's package.json. An unreadable package.json has no scripts to offer. */
function scriptsOf(repo) {
  try { return JSON.parse(repo.read('package.json')).scripts ?? {} } catch { return {} }
}

/**
 * The scripts of package.json files, as name -> the script's command with the scripts it runs written in, up to
 * three levels deep ("check": "npm run typecheck && npm run lint" holds both commands). Earlier files win.
 */
function scriptCommands(repos) {
  const raw = {}
  for (const r of repos) {
    if (!r?.files?.includes('package.json')) continue
    for (const [k, v] of Object.entries(scriptsOf(r))) if (!(k in raw) && typeof v === 'string') raw[k] = v
  }
  const call = new RegExp(`${RUNNER}([\\w:.-]+)`, 'g')
  const expand = (name, seen = new Set()) => {
    if (seen.has(name) || seen.size > 3) return ''
    seen.add(name)
    const inner = [...raw[name].matchAll(call)].map(m => m[1]).filter(n => n in raw).map(n => expand(n, seen))
    return [raw[name], ...inner].join(' ')
  }
  return Object.fromEntries(Object.keys(raw).map(n => [n, expand(n)]))
}

/**
 * Counts regex matches over matching files, one metric per named pattern.
 * options: include, exclude, patterns: { name: "regex" | { regex, flags, includeOnly } }.
 * With `viaScripts`, a file that runs a package.json script whose command matches also counts. That is how a
 * workflow that runs `npm run typecheck` is seen to run `tsc`. The scripts are read from the app and the repository root.
 * Evidence lists the first matches with file and line.
 */
export const patternCount = {
  id: 'pattern-count',
  run({ repo, app }, { include = ['**'], exclude = [], patterns, stripComments = false, viaScripts = false }) {
    if (!patterns || !Object.keys(patterns).length) throw new Error('pattern-count needs "patterns"')
    const keep = matcher(include, exclude)
    const files = repo.files.filter(keep)
    const metrics = {}
    const evidence = []
    const filesWith = {}
    const scripts = viaScripts ? scriptCommands([app, repo]) : {}
    for (const [name, spec] of Object.entries(patterns)) {
      const { regex, flags = '', include: only } = typeof spec === 'string' ? { regex: spec } : spec
      const re = new RegExp(regex, flags.includes('g') ? flags : flags + 'g')
      const inScope = only ? files.filter(matcher(only)) : files
      let count = 0
      const touched = new Set()
      const check = new RegExp(regex, flags.replace('g', ''))
      const wanted = Object.entries(scripts).filter(([, command]) => check.test(command)).map(([n]) => n)
      for (const file of inScope) {
        const text = stripComments ? blankComments(repo.read(file)) : repo.read(file)
        for (const script of wanted) {
          for (const m of text.matchAll(new RegExp(`${RUNNER}(?:--?[\\w-]+(?:=\\S+)?\\s+)*${escapeRe(script)}(?![\\w:.-])`, 'g'))) {
            count++
            touched.add(file)
            if (evidence.filter(e => e.pattern === name).length < 5) evidence.push({ pattern: name, file, line: text.slice(0, m.index).split('\n').length, note: `runs the "${script}" script (${scripts[script].slice(0, 60)})` })
          }
        }
        for (const m of text.matchAll(re)) {
          count++
          touched.add(file)
          if (evidence.filter(e => e.pattern === name).length < 5) {
            evidence.push({ pattern: name, file, line: text.slice(0, m.index).split('\n').length, note: m[0].slice(0, 100) })
          }
        }
      }
      metrics[name] = count
      filesWith[name] = touched.size
      metrics[`${name}Files`] = touched.size
    }
    return { metrics, evidence }
  }
}

/** Presence of files by glob: 1 when at least one tracked file matches, else 0. options: { checks: { name: [globs] } }. */
export const filePresence = {
  id: 'file-presence',
  run({ repo }, { checks }) {
    const metrics = {}
    const evidence = []
    for (const [name, globs] of Object.entries(checks)) {
      const keep = matcher(globs)
      const found = repo.files.filter(keep)
      metrics[name] = found.length ? 1 : 0
      if (found.length) evidence.push({ file: found[0], note: name })
    }
    return { metrics, evidence }
  }
}

/**
 * Stray or misplaced files. options: unwantedTracked (globs that should not be committed),
 * ignoreTopLevel (names that are expected on disk even though untracked).
 * `untrackedTopLevel` counts folders on disk with no tracked file, such as a stale export next to the app.
 */
export const repoLayout = {
  id: 'repo-layout',
  run({ repo }, { unwantedTracked = [], ignoreTopLevel = ['.git', 'node_modules', '.terraform', 'dist', 'coverage'] }) {
    const bad = matcher(unwantedTracked)
    const trackedBad = repo.files.filter(f => unwantedTracked.length && bad(f))
    const trackedTop = new Set(repo.files.map(f => f.split('/')[0]))
    // A folder that git itself ignores (build output, local reports) is not clutter.
    const gitIgnored = name => spawnSync('git', ['check-ignore', '-q', name], { cwd: repo.root }).status === 0
    const untracked = repo.diskEntries().filter(e => e.dir && !trackedTop.has(e.name) && !ignoreTopLevel.includes(e.name) && !gitIgnored(e.name))
    return {
      metrics: {
        topLevelEntries: trackedTop.size,
        trackedUnwanted: trackedBad.length,
        untrackedTopLevel: untracked.length
      },
      evidence: [
        ...trackedBad.slice(0, EVIDENCE_LIMIT).map(f => ({ file: f, note: 'committed, should not be' })),
        ...untracked.map(e => ({ file: e.name + '/', note: 'folder on disk, not in git' }))
      ]
    }
  }
}
