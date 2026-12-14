import test from 'node:test'
import assert from 'node:assert/strict'
import { parseArgs } from '../src/args.mjs'

test('flags take values and switches do not', () => {
  const { cmd, flags } = parseArgs(['judge', '--scorecard', 'a.json', '--send', '--out', 'dir', '--app-dir', 'app'])
  assert.equal(cmd, 'judge')
  assert.deepEqual(flags, { scorecard: 'a.json', send: true, out: 'dir', appDir: 'app' })
})

test('a switch at the end, or before another flag, does not swallow anything', () => {
  assert.equal(parseArgs(['repo', '--run-checks']).flags.runChecks, true)
  assert.deepEqual(parseArgs(['repo', '--run-checks', '--path', 'p']).flags, { runChecks: true, path: 'p' })
})

test('a flag without a value is an error, not a silent default', () => {
  assert.throws(() => parseArgs(['repo', '--path']), /--path needs a value/)
  assert.throws(() => parseArgs(['repo', '--path', '--profile', 'x']), /--path needs a value/)
})

test('positional arguments are kept', () => {
  assert.deepEqual(parseArgs(['render', 'file.json']).positional, ['file.json'])
})
