import test from 'node:test'
import assert from 'node:assert/strict'
import { scorecardFor } from '../src/run.mjs'
import { renderRepo } from '../src/render.mjs'
import { makeRepo } from './helpers.mjs'

const grade = (card, id) => card.areas.find(a => a.id === id).result.grade

const fastifyApp = {
  'package.json': JSON.stringify({ dependencies: { fastify: '5', '@fastify/cors': '11', jsonwebtoken: '9', '@fastify/rate-limit': '9' }, scripts: { test: 'vitest run' } }),
  'src/app.js': "import cors from '@fastify/cors'\nexport default async function app(fastify) {\n  fastify.setErrorHandler((e, req, reply) => reply.code(500).send())\n  fastify.addHook('onRequest', requireAuth)\n}\n",
  'src/plugins/security-headers.js': "reply.header('Strict-Transport-Security', 'max-age=1')\nreply.header('X-Content-Type-Options', 'nosniff')\n",
  'src/routes/rooms.js': [
    "export default async function (app) {",
    "  app.route({ url: '/rooms', method: 'GET', schema: { querystring: { type: 'object' } }, preHandler: requireAuth, handler: list })",
    "  app.get('/rooms/:id', { schema: { params: { type: 'object' } } }, get)",
    "  const cache = new Map(); cache.get('key')",
    "  const mine = r => r.user.orgId === r.params.orgId",
    "  app.get('/health', { schema: { params: { type: 'object' } } }, health)",
    '}'
  ].join('\n'),
  'src/lambda.js': "export const handler = awsLambdaFastify(app)\n",
  '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n'
}

test('routes are counted by their receiver, and a Map lookup is not a route', () => {
  const card = scorecardFor({ repoPath: makeRepo(fastifyApp), profileNames: ['node-api'] })
  assert.equal(card.metrics['routes.total'], 3)
})

test('route validation, authentication, headers and rate limits are read from a Fastify app', () => {
  const card = scorecardFor({ repoPath: makeRepo(fastifyApp), profileNames: ['node-api'] })
  assert.ok(card.metrics['validation.uses'] >= 2)
  assert.ok(card.metrics['auth.guards'] > 0 && card.metrics['authdeps.lib'] === 1)
  assert.ok(card.metrics['hardening.headers'] > 0 && card.metrics['hardening.cors'] > 0)
  assert.equal(card.metrics['hardeningdeps.rateLimit'], 1)
  assert.equal(grade(card, 'api-hardening'), 'A')
  assert.equal(grade(card, 'input-validation'), 'A')
  assert.equal(grade(card, 'access-control'), 'A')
})

test('a serverless handler means no shutdown hook is needed', () => {
  const card = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, 'src/routes/timeouts.js': 'const s = AbortSignal.timeout(1000)\n' }), profileNames: ['node-api'] })
  assert.ok(card.metrics['serverless.handler'] > 0)
  assert.equal(grade(card, 'runtime-readiness'), 'A-')
})

test('a client-side rate limiter for outgoing calls is not inbound rate limiting', () => {
  const files = { ...fastifyApp, 'package.json': JSON.stringify({ dependencies: { fastify: '5', jsonwebtoken: '9', '@fastify/cors': '11' } }), 'src/lib/upstream_rate_limit.js': "const ratelimit = 5; export const throttle = () => ratelimit\n" }
  const card = scorecardFor({ repoPath: makeRepo(files), profileNames: ['node-api'] })
  assert.equal(card.metrics['hardeningdeps.rateLimit'], 0)
  assert.equal(grade(card, 'api-hardening'), 'B')
})

test('a real-looking secret is found, and an identifier string is not', () => {
  const clean = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, 'src/lib/x.js': "const o = { password_template_id: 'welcome_email_reset_link' }\n" }), profileNames: ['node-api'] })
  assert.equal(clean.metrics['secrets.hardcoded'], 0)
  const dirty = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, 'src/lib/y.js': "const o = { apiKey: 'AbCd1234EfGh5678IjKl9012' }\n" }), profileNames: ['node-api'] })
  assert.equal(dirty.metrics['secrets.hardcoded'], 1)
  assert.notEqual(grade(dirty, 'secrets'), 'A')
})

test('open CORS caps the hardening grade, and a committed .env file lowers the secrets grade', () => {
  const open = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, 'src/plugins/cors.js': "app.register(cors, { origin: '*' })\n" }), profileNames: ['node-api'] })
  assert.equal(grade(open, 'api-hardening'), 'C')
  const env = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, '.env': 'A=1\n' }), profileNames: ['node-api'] })
  assert.notEqual(grade(env, 'secrets'), 'A')
})

test('string-built SQL is found, and judged areas are pending until judged', () => {
  const card = scorecardFor({ repoPath: makeRepo({ ...fastifyApp, 'src/lib/db.js': "await db.query(`select * from t where id = ${id}`)\n" }), profileNames: ['node-api'] })
  assert.equal(card.metrics['injection.sqlConcat'], 1)
  assert.notEqual(grade(card, 'injection-risks'), 'A')
  assert.match(renderRepo(card), /Judged areas without a grade:\*\* Architecture, Scalability, Security design, Reliability/)
})
