import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { TOOL_ROOT, loadProfiles, scorecardFor } from '../src/run.mjs'
import { buildBundle, isSendable, numbered } from '../src/judge/evidence.mjs'
import { scrub } from '../src/judge/scrub.mjs'
import { verifyAnswer, answerSchema } from '../src/judge/answer.mjs'
import { aggregate, judgeArea, judgeCard, planJudging, writePromptPack, describePlan } from '../src/judge/judge.mjs'
import { answersProvider } from '../src/judge/providers.mjs'
import { renderRepo } from '../src/render.mjs'
import { openRepo } from '../src/lib/repo.mjs'
import { makeRepo } from './helpers.mjs'

const items = [{ id: 'E1', file: 'src/a.ts', startLine: 10, endLine: 12, truncated: false, text: 'const a = 1\nsupabase.from(\'x\')\nexport default a\n' }]
const good = over => ({
  grade: 'C', confidence: 'medium', rationale: 'Direct database calls.', missing_evidence: [],
  findings: [{ claim: 'calls the DB', evidence_id: 'E1', quote: "supabase.from('x')" }, { claim: 'one export', evidence_id: 'E1', quote: 'export default a' }],
  ...over
})

test('files that hold secrets are never sent, and secrets in sent files are redacted', () => {
  for (const f of ['.env', '.env.local', 'prod.tfvars', 'a/server.pem', 'terraform.tfstate', 'config/secrets.json']) assert.equal(isSendable(f), false, f)
  assert.equal(isSendable('src/App.tsx'), true)
  const out = scrub('key=AKIA1234567890ABCDEF\nconst token = "abcdefghij1234"\nsk-ant-api03-abcdefghijkl\n-----BEGIN RSA PRIVATE KEY-----\nxx\n-----END RSA PRIVATE KEY-----')
  assert.doesNotMatch(out, /AKIA1234|abcdefghij1234|sk-ant-api03|BEGIN RSA/)
})

test('buildBundle honours scope, order, limits and the never-send list', () => {
  const dir = makeRepo({
    'app/src/big.ts': 'x\n'.repeat(500), 'app/src/small.ts': 'y\n', 'app/.env': 'SECRET=1\n', '.github/workflows/ci.yml': 'name: ci\n'
  })
  const repo = openRepo(dir, { appDir: 'app' }); const rootRepo = openRepo(dir)
  const b = buildBundle({ sources: [
    { scope: 'app', globs: ['src/*.ts', '.env'], order: 'largest', maxFiles: 1, maxChars: 100 },
    { scope: 'root', globs: ['.github/workflows/*.yml'] }
  ] }, { repo, rootRepo })
  assert.deepEqual(b.items.map(i => i.file), ['src/big.ts', '.github/workflows/ci.yml'])
  assert.equal(b.items[0].truncated, true)
  assert.ok(b.items[0].text.length <= 100)
  assert.deepEqual(b.items.map(i => i.id), ['E1', 'E2'])
  assert.ok(b.omitted.some(o => o.includes('.env')))
})

test('numbered excerpts keep the original line numbers', () => {
  assert.match(numbered({ startLine: 10, text: 'a\nb\n' }), / 10\| a\n {2}11\| b/)
})

test('a good answer is accepted and its citations get file and line numbers', () => {
  const v = verifyAnswer(good(), items)
  assert.deepEqual(v.problems, [])
  assert.deepEqual(v.findings.map(f => [f.file, f.line]), [['src/a.ts', 11], ['src/a.ts', 12]])
})

test('citations are checked against the evidence, not trusted', () => {
  const invented = verifyAnswer(good({ findings: [
    { claim: 'a', evidence_id: 'E9', quote: 'x' },
    { claim: 'b', evidence_id: 'E1', quote: 'this text is not in the file' },
    { claim: 'c', evidence_id: 'E1', quote: 'const a = 1' }
  ] }), items)
  assert.equal(invented.findings.length, 1)
  assert.equal(invented.problems.length, 3)
  assert.match(invented.problems.join('\n'), /unknown evidence id "E9"/)
  assert.match(invented.problems.join('\n'), /does not appear in E1/)
  assert.match(invented.problems.join('\n'), /at least 2/)
})

test('a quote that differs only in whitespace still counts; a bad grade does not', () => {
  assert.deepEqual(verifyAnswer(good({ findings: [
    { claim: 'a', evidence_id: 'E1', quote: 'const   a  =  1' }, { claim: 'b', evidence_id: 'E1', quote: 'export default a' }
  ] }), items).problems, [])
  assert.match(verifyAnswer(good({ grade: 'E' }), items).problems[0], /grade "E"/)
})

test('the schema only lets the model cite evidence ids that were provided', () => {
  const s = answerSchema(['E1', 'E2'])
  assert.deepEqual(s.properties.findings.items.properties.evidence_id.enum, ['E1', 'E2'])
  assert.equal(s.additionalProperties, false)
})

test('aggregate takes the median and leans toward the worse grade on ties', () => {
  const r = g => ({ answer: { grade: g } })
  assert.equal(aggregate([r('B'), r('C'), r('C-')]).pick.answer.grade, 'C')
  assert.equal(aggregate([r('B'), r('C')]).pick.answer.grade, 'C')
  assert.equal(aggregate([r('B'), r('D')]).spread, 5, 'B to D is five steps on the scale')
})

const fakePlan = () => ({ area: { id: 'architecture' }, promptHash: 'abc', bundle: { items, omitted: [], chars: 10 }, request: { system: 's', user: 'u', schema: {} } })

test('judgeArea: agreeing runs give a graded result with verified citations', async () => {
  const r = await judgeArea(fakePlan(), { provider: answersProvider({ architecture: [good(), good({ grade: 'C-' }), good()] }) })
  assert.equal(r.status, 'judged')
  assert.equal(r.grade, 'C')
  assert.deepEqual(r.runs, ['C', 'C', 'C-'], 'best first')
  assert.equal(r.findings[0].line, 11)
})

test('judgeArea: runs that disagree by more than one step are disputed, not averaged', async () => {
  const r = await judgeArea(fakePlan(), { provider: answersProvider({ architecture: [good({ grade: 'A' }), good({ grade: 'C' }), good({ grade: 'B' })] }) })
  assert.equal(r.status, 'disputed')
  assert.equal(r.spread, 6)
})

test('judgeArea: an answer with invented quotes is retried once, then dropped', async () => {
  const bad = good({ findings: [{ claim: 'x', evidence_id: 'E1', quote: 'nowhere' }, { claim: 'y', evidence_id: 'E1', quote: 'also nowhere' }] })
  const seen = []
  const provider = async req => { seen.push(req.user); return { answer: bad, meta: {} } }
  const r = await judgeArea(fakePlan(), { provider, repeats: 3 })
  assert.equal(r.status, 'judge-failed')
  assert.equal(seen.length, 6, 'each of 3 runs tries twice')
  assert.match(seen[1], /previous answer was rejected/)
})

test('judgeArea: a provider that throws leaves the area not graded instead of crashing', async () => {
  const r = await judgeArea(fakePlan(), { provider: async () => { throw new Error('the model declined (cyber)') } })
  assert.equal(r.status, 'judge-failed')
  assert.match(r.discarded[0], /declined/)
})

test('profiles: every judged area has a prompt file and evidence sources that point at real scopes', () => {
  for (const name of readdirSync(path.join(TOOL_ROOT, 'profiles')).map(f => f.replace('.json', '')).filter(n => n !== 'supabase')) {
    for (const a of loadProfiles([name]).areas.filter(a => a.kind === 'judged')) {
      assert.ok(a.prompt, `${name}/${a.id}: no prompt`)
      assert.ok(existsSync(path.join(TOOL_ROOT, `prompts/judge/${a.prompt}.md`)), `${name}/${a.id}: prompt file missing`)
      for (const s of a.evidence.sources) assert.ok(['app', 'root', 'infra'].includes(s.scope), `${name}/${a.id}: bad scope`)
    }
  }
  assert.match(readFileSync(path.join(TOOL_ROOT, 'prompts/judge/_system.md'), 'utf8'), /data from the repository under review/)
})

test('end to end with recorded answers: judged areas are graded, capped by measured facts, and rendered with citations', async () => {
  const dir = makeRepo({
    'package.json': '{}', 'src/App.tsx': "const x = supabase.from('t')\nexport default x\n",
    'README.md': '# app\n', 'supabase/migrations/1.sql': 'create table t (id int);\n'
  })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'], now: new Date('2026-01-02') })
  card.areas.find(a => a.id === 'architecture').caps = [{ when: { m: 'size.files', op: '>=', v: 1 }, max: 'D', why: 'a measured fact says so' }]
  const plan = planJudging(card, { repoPath: dir })
  const arch = plan.find(p => p.area.id === 'architecture')
  assert.ok(arch.bundle.items.some(i => i.file === 'src/App.tsx'))
  const ans = { grade: 'B', confidence: 'high', rationale: 'Thin boundary.', missing_evidence: ['deploy process'], findings: [
    { claim: 'direct DB call', evidence_id: arch.bundle.items.find(i => i.file === 'src/App.tsx').id, quote: "supabase.from('t')" },
    { claim: 'default export', evidence_id: arch.bundle.items.find(i => i.file === 'src/App.tsx').id, quote: 'export default x' }
  ] }
  const judged = await judgeCard(card, { plan, provider: answersProvider({ architecture: [ans], scalability: [ans], performance: [ans] }), repeats: 2, model: 'recorded' })
  const byId = Object.fromEntries(judged.areas.map(a => [a.id, a.result]))
  assert.equal(byId.architecture.status, 'judged')
  assert.equal(byId.architecture.grade, 'D', 'the cap lowers the judged grade')
  assert.deepEqual(byId.architecture.capped, ['a measured fact says so'])
  assert.equal(card.areas.find(a => a.id === 'architecture').result.status, 'pending-judgment', 'the input card is not mutated')
  assert.equal(judged.judging.promptHashes.architecture.length, 12)
  const md = renderRepo(judged)
  assert.match(md, /D \(judged\)/)
  assert.match(md, /`src\/App\.tsx:1`: direct DB call/)
  assert.match(md, /Not shown to the judge: deploy process/)
})

test('prompt pack and dry-run description are written without calling anything', () => {
  const dir = makeRepo({ 'package.json': '{}', 'src/App.tsx': 'x\n' })
  const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
  const plan = planJudging(card, { repoPath: dir })
  assert.match(describePlan(plan).join('\n'), /architecture: \d+ excerpts/)
  assert.match(describePlan(plan).join('\n'), /prompt: prompts\/judge\/node-architecture\.md/, 'the dry run names the prompt file too')
  const out = path.join(dir, 'pack')
  const files = writePromptPack(plan, out)
  assert.equal(files.length, 3)
  assert.match(readFileSync(files[0], 'utf8'), /## JSON schema/)
})

test('a scorecard cannot point the judge at files outside the prompt folder, or name a pack file outside the pack', () => {
  const dir = makeRepo({ 'package.json': '{}', 'src/App.tsx': 'x\n' })
  const planWith = change => {
    const card = scorecardFor({ repoPath: dir, profileNames: ['node-react'] })
    Object.assign(card.areas.find(a => a.id === 'architecture'), change)
    return () => planJudging(card, { repoPath: dir })
  }
  // The first one exists, so only the name check can stop it.
  for (const prompt of ['../../README', '..\\..\\README', '/etc/notes', 'C:\\notes', 'sub/x', ['../../README']]) assert.throws(planWith({ prompt }), /prompt name .* is not valid/, String(prompt))
  for (const id of ['../escaped', '..\\escaped', '/tmp/x', 'C:\\x', '']) assert.throws(planWith({ id }), /Area id .* is not valid/, id)
})

test('judgeArea: with one repeat, one verified answer is enough and is labelled as a single run', async () => {
  const r = await judgeArea(fakePlan(), { provider: answersProvider({ architecture: [good()] }), repeats: 1 })
  assert.equal(r.status, 'judged')
  assert.deepEqual(r.runs, ['C'])
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {}, overall: { grade: 'C', gpa: 2, gradedCount: 1, totalCount: 1 },
    areas: [{ id: 'architecture', title: 'Architecture', kind: 'judged', result: r }] })
  assert.match(md, /one run, C, so no consistency check/)
})



test('judged actions join the raising-the-grade table, and the report names who judged', async () => {
  const withActions = { ...good(), actions: [{ action: 'Introduce a data layer.', effort: 'Medium' }] }
  const r = await judgeArea(fakePlan(), { provider: answersProvider({ architecture: [withActions] }), repeats: 1 })
  assert.deepEqual(r.actions, withActions.actions)
  const judgedCard = { meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {},
    judging: { model: 'claude-test', repeats: 1, meta: { by: 'the greenlitcode skill' } }, overall: { grade: 'C', gpa: 2, gradedCount: 1, totalCount: 1 },
    areas: [{ id: 'architecture', title: 'Architecture', kind: 'judged', result: r }] }
  const md = renderRepo(judgedCard)
  assert.match(md, /\| 1 \| Introduce a data layer\. \| Architecture, judged C \| Medium \|/)
  assert.match(md, /graded by claude-test \(the greenlitcode skill\), one run per area/)
})

test('the shared judge prompt tells the model how to quote and which numbers it may use', () => {
  const text = readFileSync(path.join(TOOL_ROOT, 'prompts/judge/_system.md'), 'utf8')
  assert.match(text, /Quote from a single line/)
  assert.match(text, /do not join two lines/)
  assert.match(text, /Every number in your answer must appear in the measured facts or in an excerpt/)
})
