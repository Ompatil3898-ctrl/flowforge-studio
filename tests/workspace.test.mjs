import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deviceWorkspace, accountWorkspace } from '../src/workspace.ts'
import { template } from '../src/model.ts'

function storage() {
  let data = null
  return {
    getItem() {
      return data
    },
    setItem(_key, raw) {
      data = raw
    },
  }
}
test('versions survive refresh, stay independent and exclude rows, results and filenames', async () => {
  const store = storage()
  const original = deviceWorkspace(() => store)
  const graph = { ...template(0), custom: true, rows: [['not-allowed']], filename: 'not-allowed' }
  await original.save(graph)
  graph.steps[1].value = '23500'
  await original.save(graph)
  await original.record({ name: graph.name, success: true, rows: 23, results: ['not-allowed'] })
  const restored = deviceWorkspace(() => store)
  const { snapshots, runs } = await restored.list()
  assert.equal(snapshots[0].document.graph.steps[1].value, '23500')
  assert.equal(snapshots[1].document.graph.steps[1].value, '15000')
  assert.equal(runs[0].rows, 23)
  assert.doesNotMatch(store.getItem(), /not-allowed/)
  await restored.remove(snapshots[1].id)
  await restored.clearHistory()
  assert.deepEqual(await original.list(), { snapshots: [snapshots[0]], runs: [] })
})
test('keeps 30 recent summaries and does not silently overwrite the oldest workflow', async () => {
  const store = storage()
  const repo = deviceWorkspace(() => store)
  for (let i = 1; i <= 40; i++) {
    await repo.save(template(0))
    await repo.record({ name: 'Run ' + i, success: i % 2 === 0, rows: i })
  }
  await assert.rejects(repo.save(template(1)), /limit/)
  const { runs, snapshots } = await repo.list()
  assert.equal(snapshots.length, 40)
  assert.equal(runs.length, 30)
  assert.equal(runs[0].name, 'Run 40')
  assert.equal(runs.at(-1).name, 'Run 11')
})
test('corrupted storage is recoverable and not overwritten', async () => {
  const store = storage()
  store.setItem('', 'corrupt')
  const repo = deviceWorkspace(() => store)
  await assert.rejects(repo.save(template(0)), /left intact/)
  assert.equal(store.getItem(), 'corrupt')
})
test('full browser storage never reports a successful save', async () => {
  const repo = deviceWorkspace(() => ({
    getItem() {
      return null
    },
    setItem() {
      throw Error('full')
    },
  }))
  await assert.rejects(repo.save(template(0)), /storage is full/)
})
test('cloud snapshots and summaries are stripped of transient data before insert', async () => {
  const writes = []
  const client = {
    auth: {
      async getSession() {
        return { data: { session: { user: { id: 'A' } } } }
      },
    },
    from: (table) => ({
      insert: async (value) => {
        writes.push([table, value])
        return { error: null }
      },
    }),
  }
  const repo = accountWorkspace(client, 'A')
  await repo.record({ name: 'Test run', rows: 3, success: true, values: ['private'] })
  await repo.save({ ...template(1), results: ['private'] })
  assert.equal(writes[0][0], 'run_summaries')
  assert.equal(writes[1][0], 'workflow_snapshots')
  assert.doesNotMatch(JSON.stringify(writes), /private/)
  await assert.rejects(accountWorkspace(client, 'B').save(template(1)), /Account changed/)
  assert.equal(writes.length, 2)
})
