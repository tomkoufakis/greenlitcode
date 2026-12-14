import test from 'node:test'
import assert from 'node:assert/strict'
import { overall } from '../src/lib/grading.mjs'
import { serverBlocks } from '../src/collectors/web.mjs'
import { COLLECTORS } from '../src/collectors/index.mjs'
import { openRepo } from '../src/lib/repo.mjs'
import { renderRepo } from '../src/render.mjs'
import { makeRepo } from './helpers.mjs'

const area = (id, grade, weight) => ({ id, title: id, weight, result: { status: 'graded', grade } })

test('overall is a weighted average: heavy areas count more than hygiene areas', () => {
  const light = overall([area('a', 'A', 1), area('b', 'A', 1), area('c', 'C', 1)])
  const heavy = overall([area('a', 'A', 1), area('b', 'A', 1), area('c', 'C', 3)])
  assert.ok(heavy.gpa < light.gpa, 'the weak area weighs more when it is critical')
})

test('structural areas weigh the most: a weak architecture lowers the overall more than a weak security row', () => {
  const base = [area('a', 'A', 1), area('b', 'A', 1), area('c', 'A', 1)]
  const structural = overall([...base, area('architecture', 'C', 4)])
  const security = overall([...base, area('security', 'C', 3)])
  assert.ok(structural.gpa < security.gpa)
})

test('a weak critical area holds the overall down, and the report says which one', () => {
  const o = overall([area('lint', 'A', 1), area('docs', 'A', 1), area('size', 'A', 1), area('tests', 'A', 1), area('env', 'D', 3)])
  assert.equal(o.cappedBy.id, 'env')
  assert.equal(o.grade, 'C+', 'a D critical area allows at most three steps above it')
  const free = overall([area('lint', 'A', 1), area('docs', 'A', 1), area('size', 'A', 1), area('env', 'D', 1)])
  assert.equal(free.cappedBy, null, 'a weak hygiene area does not trigger the floor')
})

test('areas that are not graded are left out and counted as coverage, never as good', () => {
  const areas = [area('a', 'B', 1), area('b', 'B', 1), { id: 'c', title: 'c', result: { status: 'not-checked' } }]
  const o = overall(areas)
  assert.deepEqual([o.gradedCount, o.totalCount], [2, 3])
})

test('the report names the areas below the bar, worst first, and the coverage', () => {
  const areas = [area('fine', 'A', 1), area('meh', 'C', 1), area('bad', 'D', 3)]
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {}, overall: overall(areas),
    areas: areas.map(a => ({ ...a, kind: 'measured', basis: 'x', rules: [{ grade: a.result.grade, all: [] }], result: { ...a.result, capped: [], unverified: [] } })) })
  assert.match(md, /\*\*Below B-:\*\* bad: D, meh: C\./)
  assert.match(md, /Graded 3 of 3 areas/)
  assert.doesNotMatch(md, /\((?:c|r|tm)\)/i, 'a grade in brackets such as (C) is turned into a copyright sign by some Markdown viewers')
  assert.match(renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {}, overall: overall(areas), areas: [] }, { bar: 'A' }), /Nothing is below A\./)
})

test('nginx: each content-serving server is checked on its own, and commented headers do not count', () => {
  const conf = `http {
    server { listen 80; server_name a.example; return 444; }
    server { listen 80; server_name pub.example; root /x;
      add_header Content-Security-Policy "default-src 'self'" always;
      add_header Strict-Transport-Security "max-age=1" always;
      location / { try_files $uri =404; } }
    server { listen 80; server_name app.example; root /y;
      # add_header Content-Security-Policy "x";
      location / { try_files $uri /index.html; } }
  }`
  assert.equal(serverBlocks(conf).length, 3)
  const dir = makeRepo({ 'web/nginx.conf': conf })
  const { metrics, evidence } = COLLECTORS['nginx-headers'].run({ repo: openRepo(dir) }, {})
  assert.deepEqual([metrics.servers, metrics.serversWithCsp, metrics.serversWithHsts, metrics.cspShare], [2, 1, 1, 0.5])
  assert.match(evidence.map(e => e.note).join('\n'), /server app\.example: content security policy no/)
})

test('coupling to the data store: screens that import the client or call it directly are counted, not the data layer', () => {
  const dir = makeRepo({
    'src/lib/supabase.ts': "export const supabase = {}\n",
    'src/lib/saved.ts': "import { supabase } from './supabase'\nsupabase.from('saved')\n",
    'src/screens/A.tsx': "import { supabase } from '../lib/supabase'\nsupabase.rpc('x')\n",
    'src/components/B.tsx': "import { supabase } from '../lib/supabase'\n",
    'src/screens/C.tsx': "import { save } from '../lib/saved'\n",
    'src/screens/deep/D.tsx': "import { supabase } from '../../lib/supabase'\n"
  })
  const profile = JSON.parse(process.getBuiltinModule('node:fs').readFileSync(new URL('../profiles/node-react.json', import.meta.url), 'utf8'))
  const opt = key => profile.collectors.find(c => (c.as ?? c.id) === key).options
  const run = key => COLLECTORS['pattern-count'].run({ repo: openRepo(dir) }, opt(key)).metrics
  assert.equal(run('datastore').directCallsFiles, 2, 'the data layer and one screen call the client')
  assert.equal(run('uilayer').clientImportsFiles, 3, 'one or two levels of ../ both count')
  assert.equal(run('uilayer').directCallsFiles, 1)
})

import { raisingTheGrade } from '../src/improve.mjs'

test('raising the grade puts the heaviest area under the bar first, even when it is the hardest', () => {
  const mk = (id, grade, weight, effort) => ({ id, title: id, kind: 'measured', weight, improve: { action: `Fix ${id}.`, effort },
    rules: [{ grade: 'A', all: [{ m: 'x', op: '==', v: 1 }] }, { grade, all: [] }], result: { status: 'graded', grade, capped: [], unverified: [] } })
  const rows = raisingTheGrade([mk('lint', 'C', 1, 'Small'), mk('env', 'D', 3, 'Large'), mk('arch', 'C', 4, 'Large'), mk('docs', 'B', 1, 'Small')], {}, { bar: 'B-' })
  assert.deepEqual(rows.map(r => r.areaId), ['arch', 'env', 'lint', 'docs'])
})

test('the report carries the grade key and says what holds the grade down', () => {
  const a = (id, grade, weight) => ({ id, title: id, kind: 'measured', weight, basis: 'x', rules: [{ grade, all: [] }], result: { status: 'graded', grade, capped: [], unverified: [] } })
  const areas = [a('fine', 'A', 1), a('env', 'D', 3), a('arch', 'C', 4), a('lint', 'C', 1)]
  const md = renderRepo({ meta: { repo: 'r', head: 'h', date: 'd', rubric: 'x', tool: 't', checksRun: false }, metrics: {}, collectors: {}, overall: overall(areas), areas })
  assert.match(md, /How to read the grades: A would run in production as it is/)
  assert.match(md, /Held down mainly by env: D, arch: C, lint: C/)
})
