import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = f => readFileSync(path.join(root, f), 'utf8')

// The same pattern the workflow uses (grep -iE), written as a JavaScript regex.
const ACKNOWLEDGED = /^\s*[-*] \[x\] .*code of conduct/im

test('every issue form has a required code of conduct checkbox', () => {
  const forms = readdirSync(path.join(root, '.github/ISSUE_TEMPLATE')).filter(f => f.endsWith('.yml') && f !== 'config.yml')
  assert.ok(forms.length >= 3)
  for (const f of forms) {
    const text = read(`.github/ISSUE_TEMPLATE/${f}`)
    assert.match(text, /id: code-of-conduct\s+attributes:[\s\S]*?label: I have read and agree to follow this project's \[code of conduct\]\(https:\/\/[^)]*CODE_OF_CONDUCT\.md\)\.\s+required: true/, `${f} needs a required code of conduct checkbox`)
  }
})

test('the pull request template has the box the workflow looks for, unticked', () => {
  const template = read('.github/pull_request_template.md')
  assert.match(template, /- \[ \] I have read and agree to follow the \[code of conduct\]\(https:\/\/[^)]*CODE_OF_CONDUCT\.md\)/)
  assert.doesNotMatch(template, ACKNOWLEDGED, 'the template must start unticked')
  assert.match(template.replace('- [ ] I have read', '- [x] I have read'), ACKNOWLEDGED, 'ticking it satisfies the check')
})

test('the workflow checks the box, ignores bots, runs again when the description is edited, and never runs the description', () => {
  const wf = read('.github/workflows/conduct.yml')
  assert.match(wf, /types: \[opened, edited, reopened, synchronize\]/)
  assert.match(wf, /github\.event\.pull_request\.user\.type != 'Bot'/)
  assert.match(wf, /grep -qiE '\^\[\[:space:\]\]\*\[-\*\] \\\[x\\\] \.\*code of conduct'/)
  assert.match(wf, /PR_BODY: \$\{\{ github\.event\.pull_request\.body \}\}/)
  assert.doesNotMatch(wf.split('run: |')[1], /\$\{\{/, 'the description is passed through an environment variable, not placed in the script')
  assert.match(wf, /permissions: \{\}/)
})

test('a description without the ticked box, or with other ticked boxes, does not pass', () => {
  assert.doesNotMatch('## What changed\nx\n- [x] tests pass\n- [ ] I have read the code of conduct', ACKNOWLEDGED)
  assert.doesNotMatch('', ACKNOWLEDGED)
  assert.match('- [X] I have read and agree to follow the [Code of Conduct](u)', ACKNOWLEDGED)
})
