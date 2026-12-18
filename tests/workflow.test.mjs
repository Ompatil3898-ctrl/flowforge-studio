import test from 'node:test'
import assert from 'node:assert/strict'
import { template, samples, encodeWorkflow, decodeWorkflow } from '../src/model.ts'
import { execute } from '../engine/flow.mjs'

for (const [index, sample] of samples.entries()) {
  test('round trip and run ' + sample.title, () => {
    const graph = template(index)
    const saved = decodeWorkflow(encodeWorkflow(graph))
    assert.deepEqual(saved, graph)
    const run = (g) => execute({ ...sample.sheet, nodes: g.steps, links: g.links })
    assert.deepEqual(run(saved), run(graph))
  })
}
test('unfinished custom drafts export only graph properties', () => {
  const graph = template(0)
  graph.custom = true
  graph.links = []
  const extra = {
    ...graph,
    rows: [['private']],
    steps: graph.steps.map((s) => ({ ...s, results: ['private'] })),
  }
  const file = encodeWorkflow(extra)
  assert.ok(!file.includes('private'))
  assert.deepEqual(decodeWorkflow(file), graph)
})
for (const [name, change] of [
  ['duplicate ID', (g) => (g.steps[2].id = 'rule')],
  ['missing target', (g) => (g.links[0].to = 'unknown')],
  ['duplicate port', (g) => (g.links[1].port = 'no')],
  ['unsupported node', (g) => (g.steps[0].kind = 'constructor')],
  ['invalid position', (g) => (g.steps[0].x = null)],
  [
    'disconnected cycle',
    (g) => {
      g.steps.push({ id: 'extra', kind: 'trim', name: 'Trim', x: 10, y: 20 })
      g.links = [
        { from: 'extra', port: 'out', to: 'rule' },
        { from: 'rule', port: 'yes', to: 'extra' },
      ]
    },
  ],
])
  test('reject ' + name, () => {
    const graph = template(0)
    change(graph)
    assert.throws(
      () => decodeWorkflow(JSON.stringify({ format: 'flowforge/1', graph })),
      /Invalid workflow/,
    )
  })
test('reject invalid files', () => {
  assert.throws(() => decodeWorkflow('{'), /valid FlowForge/)
  assert.throws(() => decodeWorkflow('{"format":"flowforge/2"}'), /version/)
})

import { searchRows } from '../src/model.ts'

test('search looks past the first page and preserves original row numbers', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ['Company', 'Role ' + i])
  assert.deepEqual(searchRows(rows, ' ROLE 59 '), [{ number: 60, cells: rows[59] }])
  assert.equal(searchRows(rows, ' ').length, 60)
  assert.deepEqual(searchRows(rows, '.*'), [])
  assert.equal(searchRows(rows, 'company').length, 60)
})
