// Runs a project's own tooling (tests, type check, audit, terraform validate) and reads numbers from the output.
// Opt-in: these install nothing, but they execute the repo's scripts, so they only run with --run-checks.
import { spawnSync } from 'node:child_process'

// Terminal colour codes start with the escape character, so the control character in this pattern is intended.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g

function jsonPath(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

/**
 * options: command, args, cwd (inside the repo), timeoutMs,
 *   extract: { name: { regex, group? } | { json: "a.b.c" } }.
 * Always records exitCode. A command that cannot start (not installed) yields no metrics, so dependent areas
 * show as "not checked" instead of failing.
 */
export const command = {
  id: 'command',
  run({ repo, runChecks }, { command: cmd, args = [], cwd = '', timeoutMs = 600000, extract = {} }) {
    if (!runChecks) return { skipped: 'needs --run-checks' }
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
