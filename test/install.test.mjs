import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { installSkill } from '../scripts/install-skill.mjs'

const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'skill-install-'))

test('installs a link to the skill, so the skill can be read through it', () => {
  const skillsDir = path.join(tmp(), '.claude', 'skills')
  const r = installSkill({ skillsDir })
  assert.equal(r.status, 'installed')
  assert.ok(existsSync(path.join(skillsDir, 'greenlitcode', 'SKILL.md')))
})

test('running it twice changes nothing and says so', () => {
  const skillsDir = tmp()
  installSkill({ skillsDir })
  assert.equal(installSkill({ skillsDir }).status, 'already-installed')
})

test('never replaces a different skill of the same name', () => {
  const skillsDir = tmp()
  mkdirSync(path.join(skillsDir, 'greenlitcode'))
  writeFileSync(path.join(skillsDir, 'greenlitcode', 'SKILL.md'), 'someone else\'s skill')
  const r = installSkill({ skillsDir })
  assert.equal(r.status, 'blocked')
  assert.equal(readFileSync(path.join(skillsDir, 'greenlitcode', 'SKILL.md'), 'utf8'), 'someone else\'s skill')
  assert.match(r.message, /Nothing was changed/)
})

test('a source without SKILL.md is an error', () => {
  assert.throws(() => installSkill({ skillsDir: tmp(), source: tmp() }), /The skill was not found/)
})
