import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { encodeWorkflow, template } from '../src/model.ts'

const a = crypto.randomUUID(),
  b = crypto.randomUUID()
const db = new PGlite()
const asUser = (id) => db.query("select set_config('fixture.user_id', $1, false)", [id])
const save = (graph = template(0)) =>
  db.query('insert into workflow_snapshots(document) values ($1::jsonb) returning *', [
    encodeWorkflow(graph),
  ])
const count = async (table) => (await db.query('select count(*)::int as n from ' + table)).rows[0].n

before(async () => {
  // Only the roles and auth.uid() fixture are simulated. PostgreSQL enforces all grants and policies.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('fixture.user_id', true),'')::uuid$$;
    grant usage on schema auth to authenticated, anon;
  `)
  await db.query('insert into auth.users values ($1), ($2)', [a, b])
  await db.exec(await readFile(new URL('../database/workspace.sql', import.meta.url), 'utf8'))
})
after(() => db.close())

test('guest has no read or write access to cloud tables', async () => {
  await db.exec('set role anon')
  for (const table of ['workflow_snapshots', 'run_summaries']) {
    await assert.rejects(count(table), /permission denied/)
    await assert.rejects(db.query('insert into ' + table + ' default values'), /permission denied/)
  }
})
test('owner is server enforced and other accounts cannot read, modify or delete snapshots', async () => {
  await db.exec('set role authenticated')
  await asUser(a)
  const result = await save()
  assert.equal(result.rows[0].owner_id, a)
  await assert.rejects(
    db.query('insert into workflow_snapshots(document,owner_id) values ($1,$2)', [
      encodeWorkflow(template(1)),
      b,
    ]),
    /row-level security/,
  )
  await assert.rejects(
    db.query('update workflow_snapshots set owner_id=$1', [b]),
    /permission denied/,
  )
  await assert.rejects(
    db.query("insert into run_summaries(owner_id,name,rows,success) values ($1,'Test',8,true)", [
      b,
    ]),
    /row-level security/,
  )
  await asUser(b)
  assert.equal(await count('workflow_snapshots'), 0)
  assert.equal((await db.query('delete from workflow_snapshots')).affectedRows, 0)
  await asUser(a)
  assert.equal(await count('workflow_snapshots'), 1)
  assert.equal((await db.query('delete from workflow_snapshots')).affectedRows, 1)
})
test('Postgres rejects arbitrary input, raw rows alongside the graph, and invalid counts', async () => {
  await db.exec('set role authenticated')
  await asUser(a)
  for (const doc of [
    {},
    { format: 'flowforge/1', graph: { ...template(1), rows: [['test']] } },
    { format: 'flowforge/1', graph: template(1), rows: [] },
  ])
    await assert.rejects(
      db.query('insert into workflow_snapshots(document) values ($1)', [doc]),
      /snapshot_shape/,
    )
  await assert.rejects(
    db.query("insert into run_summaries(name,rows,success) values ('Test',2001,true)"),
    /check constraint/,
  )
})
test('only the newest 30 runs survive per account, independently of workflow snapshots', async () => {
  await db.exec('set role authenticated')
  await asUser(b)
  await db.query("insert into run_summaries(name,rows,success) values ('B', 3, true)")
  await asUser(a)
  await db.query(
    "insert into run_summaries(name,rows,success) select 'A', i, true from generate_series(1,32) i",
  )
  assert.equal(await count('run_summaries'), 30)
  assert.equal((await db.query('select min(rows) as n from run_summaries')).rows[0].n, 3)
  await db.query('delete from run_summaries')
  await asUser(b)
  assert.equal(await count('run_summaries'), 1)
})
test('the snapshot cap protects existing saves and is per account', async () => {
  await db.exec('set role authenticated')
  await asUser(a)
  await db.query(
    'insert into workflow_snapshots(document) select $1::jsonb from generate_series(1,40)',
    [encodeWorkflow(template(2))],
  )
  await assert.rejects(save(), /Workflow limit/)
  assert.equal(await count('workflow_snapshots'), 40)
  await asUser(b)
  await save()
  assert.equal(await count('workflow_snapshots'), 1)
})

test('team permissions stay scoped to the named version and recipient', async () => {
  await db.exec('reset role')
  await db.exec(await readFile(new URL('../database/sharing.sql', import.meta.url), 'utf8'))
  const other = crypto.randomUUID()
  await db.query('insert into auth.users values ($1)', [other])
  await db.exec('set role anon')
  await assert.rejects(count('snapshot_shares'), /permission denied/)
  await db.exec('set role authenticated')
  await asUser(a)
  const id = (await db.query('select id from workflow_snapshots limit 1')).rows[0].id
  const share = (owner, recipient, slot = 1) =>
    db.query(
      'insert into snapshot_shares (owner_id,recipient_id,snapshot_id,slot) values ($1,$2,$3,$4)',
      [owner, recipient, id, slot],
    )
  await assert.rejects(share(a, a), /check constraint/)
  await assert.rejects(share(a, b, 11), /check constraint/)
  await share(a, b)
  await assert.rejects(share(a, b, 2), /unique constraint/)
  await db.query("insert into run_summaries(name,rows,success) values ('Private A', 4, true)")
  await asUser(b)
  assert.equal(await count('snapshot_shares'), 1)
  assert.equal(await count('workflow_snapshots'), 2)
  assert.equal(
    (await db.query("select count(*)::int as n from run_summaries where name='Private A'")).rows[0]
      .n,
    0,
  )
  assert.equal((await db.query('delete from workflow_snapshots where id=$1', [id])).affectedRows, 0)
  await assert.rejects(share(b, other, 2), /foreign key/)
  await assert.rejects(share(a, other, 2), /row-level security/)
  await assert.rejects(db.query('update snapshot_shares set slot=5'), /permission denied/)
  await asUser(other)
  assert.equal(await count('workflow_snapshots'), 0)
  assert.equal(await count('snapshot_shares'), 0)
  assert.equal((await db.query('delete from snapshot_shares')).affectedRows, 0)
  await asUser(a)
  await db.query('delete from snapshot_shares where snapshot_id=$1', [id])
  await asUser(b)
  assert.equal(await count('workflow_snapshots'), 1)
  await asUser(a)
  await share(a, b)
  await db.query('delete from workflow_snapshots where id=$1', [id])
  assert.equal(await count('snapshot_shares'), 0)
})

test('scheduled history defaults old records to manual and accepts explicit triggers', async () => {
  await db.exec('reset role')
  await db.exec(await readFile(new URL('../database/scheduling.sql', import.meta.url), 'utf8'))
  await db.exec('set role authenticated')
  await asUser(b)
  assert.equal(
    (await db.query('select scheduled from run_summaries limit 1')).rows[0].scheduled,
    false,
  )
  await db.query(
    "insert into run_summaries(name,rows,success,scheduled) values ('Timer B',1,true,true)",
  )
  assert.equal(
    (await db.query('select count(*)::int as n from run_summaries where scheduled')).rows[0].n,
    1,
  )
  await asUser(a)
  assert.equal(
    (await db.query('select count(*)::int as n from run_summaries where scheduled')).rows[0].n,
    0,
  )
})
