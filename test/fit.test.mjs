import test from 'node:test'
import assert from 'node:assert/strict'
import { scorecardFor, loadProfiles } from '../src/run.mjs'
import { renderRepo } from '../src/render.mjs'
import { languages } from '../src/collectors/languages.mjs'
import { planJudging } from '../src/judge/judge.mjs'
import { makeRepo } from './helpers.mjs'

const csharp = { 'Api.csproj': '<Project/>\n', 'src/Program.cs': 'class P {}\n', 'src/Other.cs': 'class O {}\n', 'README.md': '# x\n' }

test('code files are counted by language, and the JavaScript share is a fraction of the code files', () => {
  const files = ['a.ts', 'b.tsx', 'c.mjs', 'd.py', 'e.cs', 'README.md', 'logo.png', 'main.tf']
  const r = languages.run({ repo: { files } })
  assert.equal(r.metrics.total, 6)
  assert.equal(r.metrics.js, 3)
  assert.equal(r.metrics.python, 1)
  assert.equal(r.metrics.csharp, 1)
  assert.equal(r.metrics.terraform, 1)
  assert.equal(r.metrics.jsShare, 0.5)
  assert.equal(languages.run({ repo: { files: ['README.md'] } }).metrics.jsShare, 0)
})

test('a C# repository is not graded by a JavaScript profile, and the report says why', () => {
  const card = scorecardFor({ repoPath: makeRepo(csharp), profileNames: ['node-tool'] })
  assert.equal(card.overall.grade, null)
  assert.ok(card.areas.every(a => a.result.status === 'not-graded'))
  assert.equal(card.meta.unfit[0].profile, 'node-tool')
  const md = renderRepo(card)
  assert.match(md, /## Not graded: the profile does not fit this repository/)
  assert.match(md, /mostly C# \(2 of 2\)/)
  assert.match(md, /Overall: not graded, because the profile does not fit this repository\./)
  assert.match(md, /Support another kind of project/)
  assert.doesNotMatch(md, /Development Stage/)
  assert.doesNotMatch(md, /Nothing is below/)
})

test('a repository with no code files at all does not fit either', () => {
  const card = scorecardFor({ repoPath: makeRepo({ 'README.md': '# docs only\n' }), profileNames: ['node-react'] })
  assert.equal(card.overall.grade, null)
  assert.match(renderRepo(card), /No code files were found in it\./)
})

test('a mostly JavaScript repository with a few scripts in another language still fits', () => {
  const files = { 'package.json': '{}', 'src/a.js': 'x\n', 'src/b.js': 'x\n', 'src/c.js': 'x\n', 'scripts/tool.py': 'print(1)\n' }
  const card = scorecardFor({ repoPath: makeRepo(files), profileNames: ['node-tool'] })
  assert.equal(card.meta.unfit, undefined)
  assert.notEqual(card.overall.grade, null)
})

test('exactly half JavaScript still fits', () => {
  const card = scorecardFor({ repoPath: makeRepo({ 'a.js': 'x\n', 'b.py': 'x\n' }), profileNames: ['node-tool'] })
  assert.equal(card.meta.unfit, undefined)
})

test('a profile that does not fit marks only its own areas, and the rest are graded', () => {
  const files = { 'package.json': '{}', 'src/App.tsx': 'export default 1\n', 'README.md': '# x\n' }
  const card = scorecardFor({ repoPath: makeRepo(files), profileNames: ['node-react', 'supabase'] })
  assert.deepEqual(card.meta.unfit.map(u => u.profile), ['supabase'])
  const byProfile = p => card.areas.filter(a => a.profile === p)
  assert.ok(byProfile('supabase').every(a => a.result.status === 'not-graded'))
  assert.ok(byProfile('node-react').some(a => a.result.status === 'graded'))
  assert.notEqual(card.overall.grade, null)
  const md = renderRepo(card)
  assert.match(md, /The areas of that profile are marked not graded/)
  assert.match(md, /Development Stage/)
})

test('a Terraform profile needs Terraform files', () => {
  const none = scorecardFor({ repoPath: makeRepo({ 'src/a.js': 'x\n' }), profileNames: ['terraform-aws'] })
  assert.equal(none.overall.grade, null)
  assert.match(none.meta.unfit[0].why, /no Terraform files/)
  const some = scorecardFor({ repoPath: makeRepo({ 'main.tf': 'resource "aws_s3_bucket" "b" {}\n' }), profileNames: ['terraform-aws'] })
  assert.equal(some.meta.unfit, undefined)
})

test('areas that were not graded because of a mismatch are not sent to the judge', () => {
  const dir = makeRepo(csharp)
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-tool'] })
  const plan = planJudging(card, { repoPath: dir })
  assert.ok(plan.length > 0 && plan.every(p => /does not fit/.test(p.skipped)))
})

test('an unknown profile name lists the ones that exist and says where to ask', () => {
  assert.throws(() => loadProfiles(['csharp']), /No profile "csharp".*Available profiles: node-api, node-react, node-tool, supabase, terraform-aws.*Support another kind of project/s)
})
