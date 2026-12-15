import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = f => readFileSync(path.join(root, f), 'utf8')
const cliSource = read('src/cli.mjs') + read('src/args.mjs')

for (const file of ['skills/greenlitcode/SKILL.md', 'AGENTS.md']) {
  test(`${file} only uses commands and options the CLI has`, () => {
    const text = read(file)
    const commands = [...text.matchAll(/node src\/cli\.mjs (\w+)/g)].map(m => m[1])
    assert.ok(commands.length > 0)
    for (const c of commands) assert.match(cliSource, new RegExp(`cmd === '${c}'`), `unknown command "${c}"`)
    const flags = new Set([...text.matchAll(/--([a-z][a-z-]*)/g)].map(m => m[1]))
    for (const f of flags) {
      const camel = f.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())
      assert.ok(cliSource.includes(`flags.${camel}`) || cliSource.includes(`'${camel}'`), `unknown option --${f}`)
    }
  })
}

test('the skill has the front matter Claude Code needs', () => {
  const text = read('skills/greenlitcode/SKILL.md')
  assert.match(text, /^---\nname: greenlitcode\ndescription: .{40,}\n---\n/)
})

test('CLAUDE.md imports AGENTS.md instead of repeating it', () => {
  assert.match(read('CLAUDE.md'), /^@AGENTS\.md$/m)
  assert.ok(read('CLAUDE.md').length < read('AGENTS.md').length, 'CLAUDE.md should only add Claude-specific parts')
})

test('AGENTS.md uses the same answers format as the skill', () => {
  assert.match(read('AGENTS.md'), /"_meta"/)
  assert.match(read('AGENTS.md'), /--prompt-pack/)
})

test('the skill uses the pack and answers format the judge reads', () => {
  const text = read('skills/greenlitcode/SKILL.md')
  assert.match(text, /"_meta"/)
  assert.match(text, /three independent helper agents/)
})
