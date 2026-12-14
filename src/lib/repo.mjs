import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * A repository under test, seen through git: only tracked files count, so
 * local leftovers and build output never change a measurement.
 * `appDir` narrows everything to a sub-folder (an app inside a larger repo).
 */
export function openRepo(root, { appDir = '' } = {}) {
  const abs = path.resolve(root)
  const git = (...args) => spawnSync('git', args, { cwd: abs, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const ls = git('ls-files', '-z')
  if (ls.status !== 0) throw new Error(`${abs} is not a git repository`)
  const prefix = appDir ? appDir.replace(/\\/g, '/').replace(/\/?$/, '/') : ''
  const files = ls.stdout.split('\0').filter(Boolean).filter(f => f.startsWith(prefix)).map(f => f.slice(prefix.length))
  const base = path.join(abs, prefix)
  const cache = new Map()

  return {
    root: abs,
    base,
    files,
    head: git('rev-parse', '--short', 'HEAD').stdout.trim(),
    name: path.basename(abs),
    exists: rel => existsSync(path.join(base, rel)),
    read(rel) {
      if (!cache.has(rel)) cache.set(rel, readFileSync(path.join(base, rel), 'utf8'))
      return cache.get(rel)
    },
    /** Top-level entries on disk, tracked or not (for stray folders). */
    diskEntries: () => readdirSync(abs, { withFileTypes: true }).map(d => ({ name: d.name, dir: d.isDirectory() }))
  }
}

/** Glob to RegExp: `**` crosses folders, `*` does not, `{a,b}` alternates. */
export function globToRegExp(glob) {
  let re = ''
  let braces = 0
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') { re += '.*'; i++; if (glob[i + 1] === '/') i++ } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else if (c === '{') { re += '(?:'; braces++ }
    else if (c === '}' && braces) { re += ')'; braces-- }
    else if (c === ',' && braces) re += '|'
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re}$`)
}

export function matcher(include = ['**'], exclude = []) {
  const inc = include.map(globToRegExp)
  const exc = exclude.map(globToRegExp)
  return f => inc.some(r => r.test(f)) && !exc.some(r => r.test(f))
}

export const countLines = text => (text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0))
