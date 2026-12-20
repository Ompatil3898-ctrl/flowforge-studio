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

test('rupee thresholds accept both grouping styles and preserve original cells', () => {
  const data = structuredClone(input)
  data.nodes[1].value = '₹15,000.50'
  data.rows = [
    ['A', 'INR 15,000.50'],
    ['B', '1,25,000'],
    ['C', '₹ 125,000'],
    ['D', '15000.49'],
    ['E', '1,5000'],
    ['F', '₹'],
  ]
  const [yes, no] = execute(data).results
  assert.deepEqual(yes.rows, data.rows.slice(0, 3))
  assert.deepEqual(no.rows, data.rows.slice(3))
})

test('invalid grouping never passes a less-than comparison', () => {
  const data = structuredClone(input)
  Object.assign(data.nodes[1], { op: 'lt', value: 'inr 1,00,000' })
  data.rows = [
    ['A', '-₹2,500'],
    ['B', '1,50'],
    ['C', '100000'],
    ['D', '₹1,000.99'],
  ]
  assert.deepEqual(execute(data).results[0].rows, [data.rows[0], data.rows[3]])
})

test('reject malformed threshold at the rule step', () => {
  const data = structuredClone(input)
  for (const value of ['₹1,,000', 'INR 15,00', '1,23,456,789', '₹Infinity', '₹,100']) {
    data.nodes[1].value = value
    assert.throws(() => execute(data), { nodeId: 'rule' })
  }
})

test('the API returns learned bands and flags a bad ML feature at the correct step', async () => {
  const data = structuredClone(input)
  data.nodes[1] = { id: 'rule', name: 'Group', kind: 'cluster', field: 'Stipend' }
  data.rows = [
    ['A', '₹12,000'],
    ['B', '9000'],
    ['C', '27,000'],
    ['D', '32000'],
  ]
  const ok = await post(JSON.stringify(data))
  assert.equal(ok.status, 200)
  const { trace, results } = await ok.json()
  assert.deepEqual(trace[1].bands, { highMin: 27000, lowMax: 12000 })
  assert.deepEqual(results[0].rows, data.rows.slice(2))
  data.nodes[1].field = 'Company'
  const invalid = await post(JSON.stringify(data))
  assert.equal(invalid.status, 422)
  assert.equal((await invalid.json()).nodeId, 'rule')
})

test('public example executes the same ML workflow as the editor and is replayable', async () => {
  const { samples, template } = await import('../src/model.ts')
  const i = samples.findIndex((sample) => sample.title === 'Delivery time clusters')
  const graph = template(i)
  const res = await fetch(url + '?example=delivery')
  assert.equal(res.status, 200)
  const { request, response } = await res.json()
  const expected = execute({ ...samples[i].sheet, nodes: graph.steps, links: graph.links })
  assert.deepEqual(response, expected)
  assert.deepEqual(await (await post(JSON.stringify(request))).json(), expected)
  assert.equal((await fetch(url + '?example=unknown')).status, 405)
})

test('outlier example round-trips through the real HTTP handler', async () => {
  const res = await fetch(url + '?example=outliers')
  assert.equal(res.status, 200)
  const { request, response } = await res.json()
  assert.deepEqual(response.results[0].rows, [['CR-103', 'Tarabai Park', '₹4,500']])
  assert.deepEqual(await (await post(JSON.stringify(request))).json(), response)
})

test('dispatch example assigns all three queues in source order and can be replayed', async () => {
  const res = await fetch(url + '?example=dispatch')
  assert.equal(res.status, 200)
  const { request, response } = await res.json()
  const { trace, results } = response
  assert.deepEqual(trace[1].routed, { case1: 3, case2: 3, other: 2 })
  assert.equal(results.length, 1)
  assert.deepEqual(
    results[0].rows.map((row) => row[0]),
    request.rows.map((row) => row[0]),
  )
  assert.deepEqual(
    results[0].rows.map((row) => row[3]),
    ['Payments', 'Access', 'General', 'Payments', 'Access', 'General', 'Payments', 'Access'],
  )
  assert.ok(request.rows.every((row) => row[3] === ''))
  assert.deepEqual(await (await post(JSON.stringify(request))).json(), response)
  assert.equal((await fetch(url + '?example=constructor')).status, 405)
})

test('external apps can submit an exported graph and flat JSON records without credentials', async () => {
  const { template, encodeWorkflow } = await import('../src/model.ts')
  const workflow = JSON.parse(encodeWorkflow(template(6)))
  const records = [
    { City: 'Pune', Status: 'Paid', Units: 3, Price: '₹450' },
    { City: 'Delhi', Status: 'Cancelled', Units: 2, Price: '₹999' },
  ]
  const res = await post(JSON.stringify({ workflow, records }))
  assert.equal(res.status, 200)
  assert.deepEqual((await res.json()).results, [
    { id: 'report', records: [{ City: 'Pune', Revenue: '1350' }] },
  ])
  for (const data of [
    { workflow, records: [{ a: ['nested'] }] },
    { workflow: {}, records },
  ]) {
    assert.equal((await post(JSON.stringify(data))).status, 422)
  }
})
