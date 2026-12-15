// Links this repository's Claude Code skill into the user's skills folder, so "grade this repository"
// works in any project. A link, not a copy, so `git pull` updates the skill. Never replaces anything.
import { existsSync, lstatSync, mkdirSync, readlinkSync, realpathSync, symlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

/**
 * @param {{ skillsDir?: string, source?: string }} [options]
 * @returns {{ status: 'installed' | 'already-installed' | 'blocked', link: string, message: string }}
 */
export function installSkill({ skillsDir = path.join(os.homedir(), '.claude', 'skills'), source = path.join(here, '..', 'skills', 'greenlitcode') } = {}) {
  const target = path.resolve(source)
  const link = path.join(skillsDir, 'greenlitcode')
  if (!existsSync(path.join(target, 'SKILL.md'))) throw new Error(`The skill was not found at ${target}`)
  if (existsSync(link) || isLink(link)) {
    const same = existsSync(link) && realpathSync(link) === realpathSync(target)
    return same
      ? { status: 'already-installed', link, message: `The skill is already installed at ${link}.` }
      : { status: 'blocked', link, message: `${link} already exists and points somewhere else${isLink(link) ? ` (${readlinkSync(link)})` : ''}. Nothing was changed. Remove it yourself if you want this version instead.` }
  }
  mkdirSync(skillsDir, { recursive: true })
  // A junction needs no administrator rights on Windows; elsewhere this is an ordinary symbolic link.
  symlinkSync(target, link, 'junction')
  return { status: 'installed', link, message: `Installed. ${link} now points to ${target}. Start a new Claude Code conversation and say "grade this repository".` }
}

function isLink(p) {
  try { return lstatSync(p).isSymbolicLink() } catch { return false }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const i = process.argv.indexOf('--skills-dir')
    const r = installSkill(i > -1 ? { skillsDir: process.argv[i + 1] } : {})
    console.log(r.message)
    process.exit(r.status === 'blocked' ? 1 : 0)
  } catch (e) {
    console.error(`error: ${e.message}`)
    process.exit(2)
  }
}
