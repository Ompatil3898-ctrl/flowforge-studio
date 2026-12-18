import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitTwoGroups } from '../engine/cluster.mjs'
import { execute, InputError } from '../engine/flow.mjs'
import { template, samples, encodeWorkflow, decodeWorkflow } from '../src/model.ts'

const index = samples.findIndex((s) => s.title === 'Delivery time clusters')
const graph = template(index)
function run(values) {
  return execute({
    columns: ['Minutes'],
    rows: values.map((x) => [x]),
    nodes: graph.steps,
    links: graph.links,
  })
}
test('groups depend on the batch, preserve row order, and show observed boundaries', () => {
  const { trace, results } = execute({
    ...samples[index].sheet,
    nodes: graph.steps,
    links: graph.links,
  })
  assert.deepEqual(trace[1].bands, { lowMax: 17, highMin: 39 })
  assert.deepEqual(
    results.map((group) => group.rows.map((row) => row[2])),
    [
      ['42', '47', '39'],
      ['14', '11', '17', '16', '12'],
    ],
  )
  assert.deepEqual(run(['14', '15', '16', '41']).trace[1].bands, { lowMax: 16, highMin: 41 })
  assert.deepEqual(run(['14', '15', '16', '41', '200']).trace[1].bands, {
    lowMax: 41,
    highMin: 200,
  })
})
test('Indian amounts, negatives and repeated values stay intact and grouped', () => {
  const values = ['₹1,25,000', '-10', 'INR 125,000', '0', '-10']
  assert.deepEqual(
    run(values).results.map((r) => r.rows.flat()),
    [
      [values[0], values[2]],
      ['-10', '0', '-10'],
    ],
  )
})
test('stable boundary for equal costs and reordered input, including large numbers', () => {
  for (const values of [
    [-1, 0, 1],
    [1, -1, 0],
    [0, 1, -1],
  ])
    assert.deepEqual(fitTwoGroups(values), { lowMax: -1, highMin: 0 })
  assert.deepEqual(fitTwoGroups([-1e305, -9e304, 9e304, 1e305]), { lowMax: -9e304, highMin: 9e304 })
})
test('invalid values, blanks, singletons and identical batches flag the ML node', () => {
  for (const cells of [
    ['1', '2', ''],
    ['10', '1,50'],
    ['1', 'abc'],
    ['3', 'Infinity'],
    ['4'],
    ['42', '42.00'],
  ])
    assert.throws(
      () => run(cells),
      (e) => e instanceof InputError && e.nodeId === 'rule',
    )
})
test('empty incoming branches are valid and do not invent a model', () => {
  const nodes = [
    ...graph.steps,
    { kind: 'split', id: 'filter', name: 'Filter', field: 'Minutes', op: 'lt', value: '0' },
    { id: 'skip', name: 'Skip', kind: 'output' },
  ]
  const links = [
    { from: 'input', port: 'out', to: 'filter' },
    { from: 'filter', port: 'yes', to: 'rule' },
    { from: 'filter', port: 'no', to: 'skip' },
    ...graph.links.slice(1),
  ]
  const { results, trace } = execute({ ...samples[index].sheet, nodes, links })
  assert.deepEqual(
    results.map((group) => group.rows.length),
    [0, 0, 8],
  )
  assert.equal(trace.find((t) => t.id === 'rule').bands, undefined)
})
test('reject raw out ports and missing features in saved ML workflows', () => {
  for (const mutate of [(g) => (g.links[1].port = 'out'), (g) => delete g.steps[1].field]) {
    const file = JSON.parse(encodeWorkflow(graph))
    mutate(file.graph)
    assert.throws(() => decodeWorkflow(JSON.stringify(file)), /Invalid workflow/)
  }
})
test('the fitted split minimizes squared error against brute force on small batches', () => {
  function loss(rows) {
    const mean = rows.reduce((s, x) => s + x, 0) / rows.length
    return rows.reduce((s, x) => s + (x - mean) ** 2, 0)
  }
  for (let i = 1; i <= 70; i++) {
    const v = Array.from({ length: 14 }, (_, j) => (j * j + 3 * i * j) % 29).sort((a, b) => a - b)
    const score = (k) => loss(v.slice(0, k)) + loss(v.slice(k))
    const optimum = Math.min(...v.slice(1).map((_, k) => score(k + 1)))
    assert.ok(Math.abs(score(v.indexOf(fitTwoGroups(v).highMin)) - optimum) < 1e-8)
  }
})
