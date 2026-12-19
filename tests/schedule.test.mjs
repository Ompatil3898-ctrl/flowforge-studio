import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterRun, localTime, plan } from '../src/schedule.ts'

test('one-time schedules clear after the first run', () => {
  assert.equal(afterRun(plan(2000, 0, 1000), 2001), null)
})
test('timers reject past dates, invalid dates and unsupported frequencies', () => {
  for (const at of [0, 1000, Infinity, NaN, Number.MAX_SAFE_INTEGER])
    assert.throws(() => plan(at, 15, 1000))
  for (const n of [-1, 1, 0.5, NaN]) assert.throws(() => plan(2000, n, 1000))
})
test('waking late skips missed runs without drifting', () => {
  const first = 1731234000000
  for (const repeat of [15, 60, 1440]) {
    const step = repeat * 60000
    const timer = plan(first, repeat, first - 1)
    assert.equal(afterRun(timer, first).at, first + step)
    assert.equal(afterRun(timer, first + 5 * step + 156).at, first + 6 * step)
    assert.equal(afterRun(timer, first + step).at, first + 2 * step)
  }
})
test('the date picker uses local time', () => {
  const date = new Date(2026, 11, 19, 18, 45)
  assert.equal(localTime(+date), '2026-12-19T18:45')
})
