import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { TOOL_ROOT } from '../src/run.mjs'
import { scrub } from '../src/judge/scrub.mjs'
import { buildBundle } from '../src/judge/evidence.mjs'
import { openRepo } from '../src/lib/repo.mjs'
import { makeRepo } from './helpers.mjs'

const lines = s => s.split('\n').length

test('secrets without quotes are redacted in settings, scripts and documents', () => {
  const cases = [
    ['ci.yml', 'API_KEY: hunter2x'], ['ci.yml', 'password: hunter2x'], ['ci.yml', '  - db_password: my hunter2x phrase # note'],
    ['ci.yml', 'password: "hunter2x"'], ['ci.yml', "password: 'it''s hunter2x'"], ['ci.yml', '"password": hunter2x'],
    ['ci.yml', 'API_KEY: ${KEY:-hunter2x}'], ['ci.yml', "token: ${{ secrets.T || 'hunter2x' }}"],
    ['ci.yml', 'run: deploy --token hunter2x --force'], ['ci.yml', 'run: API_KEY=hunter2x npm run deploy'],
    ['ci.yml', 'password: |\n  hunter2x\n  hunter2x\nnext: 1'], ['ci.yml', 'password: >-\r\n  hunter2x\r\nnext: 1'], ['ci.yml', 'password:\n  hunter2x\nnext: 1'],
    ['ci.yml', '- name: DB_PASSWORD\n  value: hunter2x'], ['ci.yml', 'SECRET_KEY_BASE: hunter2x'], ['ci.yml', 'API_KEY_PROD: hunter2x'],
    ['Dockerfile', 'ENV DB_PASS=hunter2x PORT=1'], ['Dockerfile', 'ENV DB_PASSWORD hunter2x'], ['Dockerfile', 'ARG TOKEN=hunter2x'],
    ['nginx.conf', 'proxy_set_header X-Api-Key hunter2x;'], ['bin/deploy', '#!/bin/sh\nexport AWS_SECRET_ACCESS_KEY=hunter2x'],
    ['README.md', 'Run `API_KEY=hunter2x npm start`'], ['README.md', 'Password: hunter2x (change it)'], ['app.ini', 'password = hunter2x']
  ]
  for (const [file, text] of cases) {
    const out = scrub(text, file)
    assert.doesNotMatch(out, /hunter2x/, `${file}: ${text}`)
    assert.match(out, /\[REDACTED\]/, `${file}: ${text}`)
    assert.equal(lines(out), lines(text), `line numbers are kept: ${text}`)
  }
  assert.equal(scrub('password: |\n  hunter2x\nnext: 1', 'a.yml'), 'password: |\n  [REDACTED]\nnext: 1', 'only the value goes')
  assert.equal(scrub('- password: |\n    hunter2x\n  next: 1', 'a.yml'), '- password: |\n    [REDACTED]\n  next: 1', 'the next setting stays')
  assert.equal(scrub('ENV DB_PASS=hunter2x PORT=1', 'Dockerfile'), 'ENV DB_PASS=[REDACTED]', 'the rest of the line goes')
  assert.doesNotMatch(scrub('A_TOKEN=$X B_TOKEN=hunter2x', 'a.sh'), /hunter2x/, 'a safe value does not protect the next one')
  assert.doesNotMatch(scrub('password: true hunter2x', 'a.yml'), /hunter2x/, 'a safe word must be the whole value')
})

test('secrets in quotes, URLs and headers are redacted in every kind of file', () => {
  for (const [file, text] of [
    ['package.json', '{ "password": "hunter2x" }'], ['a.ts', "const token: string = 'hunter2x'"], ['a.ts', 'const apiKey = `hunter2x`'],
    ['a.ts', "if (password === 'hunter2x') x()"], ['a.ts', "const url = 'postgres://app:hunter2x@db/x'"], ['a.ts', "h('Authorization', 'Bearer hunter2x')"],
    ['main.tf', '{ name = "DB_PASSWORD", value = "hunter2x" }'], ['1.sql', "create role app password 'hunter2x';"]
  ]) assert.doesNotMatch(scrub(text, file), /hunter2x/, `${file}: ${text}`)
})

test('references, settings and code expressions are left for the judge to read', () => {
  for (const [file, text] of [
    ['ci.yml', 'token: ${{ secrets.DEPLOY_TOKEN }}'], ['ci.yml', 'token: "${{ secrets.DEPLOY_TOKEN }}"'], ['ci.yml', 'API_KEY=${{ secrets.API_KEY }} npm start'],
    ['ci.yml', 'permissions:\n  id-token: write\n  contents: read'], ['ci.yml', 'secrets: inherit'], ['ci.yml', 'password: $DB_PASSWORD'],
    ['ci.yml', 'token_ttl: 3600\nmax_tokens: 4096\nsecretName: app'], ['ci.yml', 'secret:\n  secretName: app'], ['template.yml', 'Password: !Ref DbPassword'],
    ['serverless.yml', 'apiKey: ${ssm:/app/key}'], ['ci.yml', 'run: deploy --token "$TOKEN"'], ['ci.yml', 'url: postgres://app:${DB_PASSWORD}@db/x'],
    ['a.ts', 'const token = getToken()'], ['a.ts', 'function f(password: string, secret: Secret) {}'], ['a.ts', "{ password: 'text' }"],
    ['main.tf', 'password = var.db_password'], ['main.tf', 'password = "${var.db_password}"'], ['bin/x', '#!/usr/bin/env node\nconst token = getToken()'],
    ['ci.yml', 'run: echo ${{ secrets.GITHUB_TOKEN }} | docker login --password-stdin'], ['ci.yml', 'run: echo $DB_PASSWORD | tool'],
    ['ci.yml', "if: secrets.DEPLOY_TOKEN != ''"], ['README.md', 'Basic authentication uses a token.']
  ]) assert.equal(scrub(text, file), text, file)
})

test('every name in config/redaction.json is redacted, and every safe word is kept', () => {
  const config = JSON.parse(readFileSync(path.join(TOOL_ROOT, 'config/redaction.json'), 'utf8'))
  for (const name of config.secretNames) {
    const key = `app${name.startsWith('_') ? '' : '_'}${name}`
    for (const k of [key, key.toUpperCase(), key.replaceAll('_', '-')]) assert.equal(scrub(`${k}: hunter2x`, 'a.yml'), `${k}: [REDACTED]`)
  }
  for (const word of config.safeWords) assert.equal(scrub(`token: ${word}`, 'a.yml'), `token: ${word}`)
  assert.equal(scrub('bypass: hunter2x', 'a.yml'), 'bypass: hunter2x', 'a leading _ needs a separator')
})

test('scrubbing long lines stays fast', () => {
  const start = Date.now()
  for (const s of ['a', '-', 'password', 'name:', ' ', '://', 'token: |\n ', '${{', '\\"']) scrub(s.repeat(Math.ceil(100000 / s.length)), 'a.yml')
  assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`)
})

test('the evidence bundle scrubs each file by its kind', () => {
  const dir = makeRepo({ '.github/workflows/ci.yml': 'env:\n  API_KEY: hunter2x\n', 'src/a.ts': 'const token = getToken()\n' })
  const repo = openRepo(dir)
  const { items } = buildBundle({ sources: [{ globs: ['.github/**', 'src/**'] }] }, { repo, rootRepo: repo })
  assert.deepEqual(items.map(i => i.text), ['env:\n  API_KEY: [REDACTED]\n', 'const token = getToken()\n'])
})
