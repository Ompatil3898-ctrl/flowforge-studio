import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { runDaily, accepts } from '../api/daily.js'
import delivery from '../engine/delivery.json' with { type: 'json' }

const db = new PGlite()
const owner = crypto.randomUUID(),
  other = crypto.randomUUID()
const token = crypto.randomUUID()
const asUser = async (id) => {
  await db.exec('set role authenticated')
  await db.query("select set_config('fixture.user_id',$1,false)", [id])
}
const asWorker = async (secret) => {
  await db.exec('set role anon')
  await db.query("select set_config('request.headers',$1,false)", [
    JSON.stringify({ 'x-flowforge-runner': secret }),
  ])
}
const register = (id, input = delivery) =>
  db.query(
    "insert into daily_workflows (owner_id,name,payload) values ($1,'Delivery check',$2) returning id",
    [id, input],
  )
const call = async (op, body) => {
  if (op === 'daily_claim')
    return (await db.query('select public.daily_claim() as batch')).rows[0].batch
  assert.equal(op, 'daily_finish')
  return (
    await db.query('select public.daily_finish($1::jsonb) as count', [JSON.stringify(body.results)])
  ).rows[0].count
}
before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('fixture.user_id', true),'')::uuid$$;
    grant usage on schema auth to authenticated, anon;
  `)
  for (const file of ['workspace', 'scheduling', 'daily'])
    await db.exec(await readFile(new URL('../database/' + file + '.sql', import.meta.url), 'utf8'))
  await db.query('insert into auth.users values ($1), ($2)', [owner, other])
  await db.query(
    "insert into flowforge_jobs.runner(verifier) values (sha256(convert_to($1,'UTF8')))",
    [token],
  )
})
after(() => db.close())
test('the HTTP job rejects missing, malformed and unrelated tokens', () => {
  assert.ok(!accepts('', undefined))
  assert.ok(!accepts('Bearer ' + token.slice(1), token))
  assert.ok(!accepts('Bearer ' + crypto.randomUUID(), token))
  assert.ok(accepts('Bearer ' + token, token))
})
test('the owner is enforced and neither a guest nor another member can access scheduled input', async () => {
  await asUser(owner)
  await assert.rejects(register(other), /row-level security/)
  await assert.rejects(register(owner, { ...delivery, extra: 'x' }), /bounded_daily_input/)
  await register(owner)
  await assert.rejects(register(owner), /unique constraint/)
  await asUser(other)
  assert.equal((await db.query('select * from daily_workflows')).rows.length, 0)
  assert.equal((await db.query('delete from daily_workflows')).affectedRows, 0)
  await assert.rejects(
    db.query('update daily_workflows set claimed_on=current_date'),
    /permission denied/,
  )
  await assert.rejects(call('daily_claim', {}), /permission denied/)
  await asWorker('wrong')
  assert.equal((await db.query('select daily_ready() as ready')).rows[0].ready, false)
  await assert.rejects(call('daily_claim', {}), /insufficient_privilege|permission denied/)
  await assert.rejects(db.query('select * from daily_workflows'), /permission denied/)
  await assert.rejects(db.query('select * from flowforge_jobs.runner'), /permission denied/)
})
test('daily jobs run end to end with real SQL, grouping counts, errors and duplicate prevention', async () => {
  await asUser(other)
  await register(other, { ...delivery, links: [] })
  await asWorker(token)
  assert.equal((await db.query('select daily_ready() as ready')).rows[0].ready, true)
  assert.equal(await runDaily(call), 2)
  assert.equal(await runDaily(call), 0)
  await asUser(owner)
  const saved = (await db.query('select last_result from daily_workflows')).rows[0].last_result
  assert.deepEqual(saved, { success: true, counts: [3, 5] })
  assert.deepEqual((await db.query('select rows,success,scheduled from run_summaries')).rows, [
    { rows: 8, success: true, scheduled: true },
  ])
  await asUser(other)
  assert.equal((await db.query('select success from run_summaries')).rows[0].success, false)
})
test('cancellation during a run cannot affect a replacement', async () => {
  await asUser(owner)
  await db.exec('delete from daily_workflows')
  await register(owner)
  await asWorker(token)
  const [job] = await call('daily_claim', {})
  await asUser(owner)
  await db.exec('delete from daily_workflows')
  await register(owner)
  await asWorker(token)
  assert.equal(
    await call('daily_finish', {
      results: [{ id: job.id, claimed_on: job.claimed_on, counts: [3, 5], success: true }],
    }),
    0,
  )
})

test('daily endpoint refuses guests and sends only aggregate results back to the database', async (t) => {
  const { default: daily } = await import('../api/daily.js')
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.CRON_SECRET = token
  process.env.VITE_SUPABASE_URL = 'https://test.supabase.co'
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture'
  const target = {
    status(n) {
      this.code = n
      return this
    },
    setHeader(name, value) {
      assert.equal(name, 'Cache-Control')
      assert.match(value, /no-store/)
    },
    end() {},
    json(body) {
      this.body = body
    },
  }
  const id = crypto.randomUUID()
  const claimed_on = '2026-12-19'
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers['x-flowforge-runner'], token)
    assert.equal(opts.redirect, 'error')
    calls.push(url)
    if (url.endsWith('/daily_claim')) return Response.json([{ id, claimed_on, payload: delivery }])
    assert.deepEqual(JSON.parse(opts.body), {
      results: [{ id, claimed_on, success: true, counts: [3, 5] }],
    })
    return Response.json(1)
  })
  await daily({ method: 'POST', headers: {} }, target)
  assert.equal(target.code, 405)
  await daily({ method: 'GET', headers: {} }, target)
  assert.equal(target.code, 401)
  assert.equal(calls.length, 0)
  await daily({ method: 'GET', headers: { authorization: 'Bearer ' + token } }, target)
  assert.equal(target.code, 200)
  assert.deepEqual(target.body, { recorded: 1 })
  assert.deepEqual(calls, [
    'https://test.supabase.co/rest/v1/rpc/daily_claim',
    'https://test.supabase.co/rest/v1/rpc/daily_finish',
  ])
})
test('daily processor caps a full window and isolates bad input', async () => {
  let batch = 0
  const n = await runDaily(async (op, args) => {
    if (op === 'daily_claim') {
      batch++
      return [null, delivery, delivery, delivery].map((payload, i) => ({ id: i, payload }))
    }
    assert.deepEqual(
      args.results.map((r) => r.success),
      [false, true, true, true],
    )
    return args.results.length
  })
  assert.deepEqual([batch, n], [5, 20])
})
