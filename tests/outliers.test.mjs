import test from 'node:test'
import assert from 'node:assert/strict'
import { flagOutliers } from '../engine/outliers.mjs'
import { execute } from '../engine/flow.mjs'
import fees from '../engine/outliers.json' with { type: 'json' }

test('nearest-neighbour distances flag unusual small and large values without reordering', () => {
  const values = [-500, 6, 8, 12, 5, 18, 4, 1000, 16, 9, 7, 11]
  assert.deepEqual(
    flagOutliers(values),
    values.map((n) => Math.abs(n) > 100),
  )
  assert.deepEqual(flagOutliers(values.toReversed()), flagOutliers(values).toReversed())
})
test('ties, repeated values and a large input remain deterministic', () => {
  const values = Array(1999).fill(14).concat(2)
  assert.deepEqual(flagOutliers(values), Array(1999).fill(false).concat(true))
  assert.deepEqual(flagOutliers(Array(6).fill(5)), Array(6).fill(false))
  assert.equal(flagOutliers([1, 1, 1, 2, 3]), null)
  assert.equal(flagOutliers([1, 2, 3, 4, 5, Infinity]), null)
})
test('outlier branch handles Indian amounts, invalid cells and undersized batches', () => {
  const { trace, results } = execute(fees)
  assert.equal(trace[1].neighbors, 3)
  assert.deepEqual(results[0].rows, [fees.rows[2]])
  assert.deepEqual(
    results[1].rows,
    fees.rows.filter((_, i) => i !== 2),
  )
  const bad = structuredClone(fees)
  bad.rows[0][2] = ''
  assert.throws(
    () => execute(bad),
    (e) => e.nodeId === 'rule' && /non-numeric/.test(e.message),
  )
  assert.throws(() => execute({ ...fees, rows: fees.rows.slice(0, 5) }), /6 or more/)
})
