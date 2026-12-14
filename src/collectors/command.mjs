// Runs a project's own tooling (tests, type check, audit, terraform validate) and reads numbers from the output.
// Opt-in: these install nothing, but they execute the repo's scripts, so they only run with --run-checks.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

/** @type {[string, string[]][]} */
const LOCKFILES = [['bun', ['bun.lock', 'bun.lockb']], ['pnpm', ['pnpm-lock.yaml']], ['yarn', ['yarn.lock']], ['npm', ['package-lock.json', 'npm-shrinkwrap.json']]]

/**
 * Which package manager a project uses, from its lock file (the app folder first, then the repository root).
 * @param {any} repo
 * @returns {string}
 */
export function detectPackageManager(repo) {
  for (const dir of [repo.base, repo.root]) for (const [pm, names] of LOCKFILES) if (names.some(n => existsSync(path.join(dir, n)))) return pm
  return 'npm'
}

const installed = tool => spawnSync(tool, ['--version'], { encoding: 'utf8', shell: true }).status === 0

// Terminal colour codes start with the escape character, so the control character in this pattern is intended.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g

function jsonPath(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

/**
 * options: command, args, cwd (inside the repo), timeoutMs,
 *   extract: { name: { regex, group? } | { json: "a.b.c" } }.
 *   command "{pm}" means the project's package manager, found from its lock file. It falls back to npm when that
 *   tool is not installed, which is fine for running scripts. With `argsByPm` ({ npm: [...], pnpm: [...] }) the
 *   arguments depend on the package manager, and one without an entry is skipped with a reason instead of run
 *   wrongly (for example an npm audit in a bun project has no npm lock file to read).
 * Always records exitCode. A command that cannot start (not installed) yields no metrics, so dependent areas
 * show as "not checked" instead of failing.
 */
export const command = {
  id: 'command',
  run({ repo, runChecks }, { command: wanted, args: plainArgs = [], argsByPm = /** @type {Record<string, string[]> | null} */ (null), cwd = '', timeoutMs = 600000, extract = {} }) {
    if (!runChecks) return { skipped: 'needs --run-checks' }
    let cmd = wanted, args = plainArgs
    if (wanted === '{pm}') {
      const pm = detectPackageManager(repo)
      if (argsByPm) {
        if (!argsByPm[pm]) return { skipped: `the dependency audit is not read for ${pm} projects yet` }
        args = argsByPm[pm]
      }
      cmd = !argsByPm && pm !== 'npm' && !installed(pm) ? 'npm' : pm
    }
    const res = spawnSync(cmd, args, {
      cwd: cwd ? `${repo.base}/${cwd}` : repo.base,
      encoding: 'utf8',
      shell: true,
      timeout: timeoutMs,
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1' }
    })
    const out = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.replace(ANSI, '')
    // 127 / 9009: shell could not find the program.
    if (res.error || res.status === null || res.status === 127 || res.status === 9009 || /is not recognized as an internal or external command|command not found/i.test(out.slice(0, 400))) {
      return { error: `could not run "${cmd} ${args.join(' ')}": ${res.error?.message ?? out.trim().split('\n')[0]}` }
    }
    const metrics = { exitCode: res.status }
    const unread = [] // metrics that could not be read; they stay missing and are listed in the evidence
    for (const [name, spec] of Object.entries(extract)) {
      if (spec.json) {
        try {
          const start = out.indexOf('{')
          const val = jsonPath(JSON.parse(out.slice(start)), spec.json)
          if (typeof val === 'number') metrics[name] = val
        } catch (e) { unread.push(`could not read ${name} from the output (${e.message})`) }
      } else {
        // regex may be a list, for tools that print the same number in different formats: the first match wins
        const found = (Array.isArray(spec.regex) ? spec.regex : [spec.regex]).map(r => out.match(new RegExp(r, 'm'))).find(Boolean)
        if (found) metrics[name] = Number(found[spec.group ?? 1])
        else if (spec.default !== undefined) metrics[name] = spec.default
      }
    }
    return { metrics, evidence: [{ note: `${cmd} ${args.join(' ')} exited ${res.status}` }, ...unread.map(note => ({ note }))] }
  }
}
