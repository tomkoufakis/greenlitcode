import test from 'node:test'
import assert from 'node:assert/strict'
import { scorecardFor } from '../src/run.mjs'
import { renderRepo } from '../src/render.mjs'
import { buildBundle } from '../src/judge/evidence.mjs'
import { openRepo } from '../src/lib/repo.mjs'
import { makeRepo } from './helpers.mjs'

const grade = (card, id) => card.areas.find(a => a.id === id).result.grade

const api = {
  'package.json': JSON.stringify({ dependencies: { fastify: '5', '@fastify/cors': '11', jsonwebtoken: '9' } }),
  'src/app.js': "import cors from '@fastify/cors'\nexport default async function app(fastify) {\n  fastify.setErrorHandler(() => {})\n  fastify.addHook('onRequest', requireAuth)\n  fastify.get('/x', { schema: { params: { type: 'object' } } }, h)\n}\n",
  'src/plugins/headers.js': "reply.header('Strict-Transport-Security', 'max-age=1')\nreply.header('X-Content-Type-Options', 'nosniff')\nconst orgId = 1\n",
  'src/lib/log.js': "request.log.info('x'); const redact = ['password']\n",
  '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n'
}
const infra = {
  'modules/api/waf.tf': 'resource "aws_wafv2_web_acl" "api" {\n  rule { statement { rate_based_statement { limit = 1000 } } }\n}\n',
  'modules/api/monitoring.tf': 'resource "aws_cloudwatch_metric_alarm" "errors" {}\n',
  'environments/dev/main.tf': 'module "api" {}\n',
  'environments/prod/main.tf': 'module "api" {}\n',
  'environments/dev/dev.auto.tfvars': 'x = 1\n'
}

test('without an infrastructure repository the credits are zero, and the report says it was not given', () => {
  const card = scorecardFor({ repoPath: makeRepo(api), profileNames: ['node-api'] })
  assert.equal(card.metrics['infra.provided'], 0)
  assert.equal(card.metrics['infra.rateLimit'], 0)
  assert.equal(grade(card, 'api-hardening'), 'B')
  assert.equal(grade(card, 'environments'), 'D')
  const md = renderRepo(card)
  assert.match(md, /No infrastructure repository was given/)
  assert.match(md, /not checked, no infrastructure repository was given/)
  assert.equal(card.meta.infra, undefined)
})

test('an infrastructure repository credits rate limiting, alarms and environments, and the report says so', () => {
  const card = scorecardFor({ repoPath: makeRepo(api), profileNames: ['node-api'], infraPath: makeRepo(infra) })
  assert.equal(card.metrics['infra.provided'], 1)
  assert.ok(card.metrics['infra.rateLimit'] > 0 && card.metrics['infra.waf'] === 1 && card.metrics['infra.alarms'] === 1)
  assert.equal(card.metrics['infraenv.nonProd'], 1)
  assert.equal(card.metrics['infraenv.prod'], 1)
  assert.equal(grade(card, 'api-hardening'), 'A')
  assert.equal(grade(card, 'environments'), 'A')
  assert.equal(grade(card, 'observability'), 'A')
  const md = renderRepo(card)
  assert.match(md, /Infrastructure repository read:\*\*/)
  assert.doesNotMatch(md, /No infrastructure repository was given/)
  assert.ok(card.meta.infra.name)
})

test('an infrastructure repository with nothing relevant gives no credit, and says "no"', () => {
  const card = scorecardFor({ repoPath: makeRepo(api), profileNames: ['node-api'], infraPath: makeRepo({ 'main.tf': 'resource "aws_s3_bucket" "b" {}\n' }) })
  assert.equal(card.metrics['infra.provided'], 1)
  assert.equal(grade(card, 'api-hardening'), 'B')
  assert.equal(grade(card, 'environments'), 'D')
  assert.match(renderRepo(card), /infrastructure repository \(a web firewall rule or API throttling\): no/)
})

test('infrastructure files are not counted as the API\'s own source', () => {
  const card = scorecardFor({ repoPath: makeRepo(api), profileNames: ['node-api'], infraPath: makeRepo(infra) })
  const without = scorecardFor({ repoPath: makeRepo(api), profileNames: ['node-api'] })
  assert.equal(card.metrics['size.files'], without.metrics['size.files'])
})

test('judge evidence can come from the infrastructure repository, and is skipped when there is none', () => {
  const spec = { sources: [{ scope: 'infra', globs: ['**/*.tf'], maxFiles: 5, maxChars: 2000 }] }
  const repo = openRepo(makeRepo(api))
  const withInfra = buildBundle(spec, { repo, rootRepo: repo, infraRepo: openRepo(makeRepo(infra)) })
  assert.ok(withInfra.items.length >= 3 && withInfra.items.every(i => i.scope === 'infra'))
  assert.equal(buildBundle(spec, { repo, rootRepo: repo }).items.length, 0)
})

test('node-react can also credit environments from the infrastructure repository', () => {
  const web = { 'package.json': '{}', 'src/App.tsx': 'export default 1\n' }
  const card = scorecardFor({ repoPath: makeRepo(web), profileNames: ['node-react'], infraPath: makeRepo(infra) })
  assert.equal(grade(card, 'environments'), 'A')
  assert.equal(grade(scorecardFor({ repoPath: makeRepo(web), profileNames: ['node-react'] }), 'environments'), 'D')
})
