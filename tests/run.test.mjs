import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execute } from '../engine/flow.mjs'
import app from '../api/run.js'
import { once } from 'node:events'
const input = {
  columns: ['Company', 'Stipend'],
  rows: [
    ['A', '15000'],
    ['B', '13000'],
    ['C', '20000'],
    ['D', ''],
    ['E', 'N/A'],
  ],
  nodes: [
    { id: 'src', kind: 'source', name: 'Import' },
    { id: 'rule', name: 'Filter', kind: 'split', field: 'Stipend', op: 'gte', value: '15000' },
    { id: 'a', name: 'Yes', kind: 'output' },
    { id: 'b', name: 'No', kind: 'output' },
  ],
  links: [
    { from: 'src', to: 'rule', port: 'out' },
    { from: 'rule', to: 'a', port: 'yes' },
    { from: 'rule', to: 'b', port: 'no' },
  ],
}
test('boundary, blanks, non-numeric data and stable ordering', () => {
  const run = execute(input)
  assert.deepEqual(
    run.results.map((r) => r.rows.map((row) => row[0])),
    [
      ['A', 'C'],
      ['B', 'D', 'E'],
    ],
  )
  assert.deepEqual(run.trace[1].routed, { yes: 2, no: 3 })
})
for (const [op, value, matches] of [
  ['lt', '15000', 1],
  ['eq', 'n/a', 1],
  ['contains', '00', 3],
  ['filled', '', 4],
  ['gte', '99999', 0],
]) {
  test('comparison ' + op, () => {
    const data = structuredClone(input)
    Object.assign(data.nodes[1], { op, value })
    assert.equal(execute(data).results[0].rows.length, matches)
  })
}
test('trim and deduplicate without deleting blank keys', () => {
  const data = structuredClone(input)
  data.rows = [
    [' aa ', '1 '],
    ['AA', '2'],
    ['', '3'],
    ['', '4'],
  ]
  data.nodes.splice(
    1,
    1,
    { kind: 'trim', id: 'clean', name: 'Clean' },
    { kind: 'unique', field: 'Company', id: 'key', name: 'Unique' },
  )
  data.nodes.pop()
  data.links = [
    { from: 'src', port: 'out', to: 'clean' },
    { from: 'clean', port: 'out', to: 'key' },
    { from: 'key', port: 'out', to: 'a' },
  ]
  assert.deepEqual(execute(data).results[0].rows, [
    ['aa', '1'],
    ['', '3'],
    ['', '4'],
  ])
})
for (const [name, mutate] of [
  ['missing output', (d) => d.links.pop()],
  ['invalid field', (d) => (d.nodes[1].field = 'Salary')],
  ['non numeric rule', (d) => (d.nodes[1].value = '15K')],
  ['duplicate column', (d) => (d.columns[0] = 'Stipend')],
  ['row width', (d) => d.rows[1].pop()],
  ['duplicate port', (d) => (d.links[1].port = 'no')],
  ['oversized batch', (d) => (d.rows = Array(2001).fill(d.rows[0]))],
  ['invalid type', (d) => (d.nodes[1].kind = 'other')],
  ['disconnected step', (d) => d.nodes.push({ id: 'unused', kind: 'output', name: 'Other' })],
  ['self-loop', (d) => (d.links[1].to = 'rule')],
])
  test('reject ' + name, () => {
    const d = structuredClone(input)
    mutate(d)
    assert.throws(() => execute(d), { name: 'Error' })
  })
let server, url
before(async () => {
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api/run'
})
after(() => server.close())
function post(body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
}
test('POST result is stateless and uncached', async () => {
  const res = await post(JSON.stringify(input))
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await res.json(), execute(input))
})
test('reject invalid HTTP input', async () => {
  assert.equal((await fetch(url)).status, 405)
  assert.equal((await fetch(url, { method: 'POST', body: 'no' })).status, 415)
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('{}')).status, 422)
  assert.equal((await post(JSON.stringify({ big: 'a'.repeat(800000) }))).status, 413)
})
