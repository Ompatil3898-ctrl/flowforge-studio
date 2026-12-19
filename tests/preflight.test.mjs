import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkWorkspace } from '../checks/workspace.mjs'

const env = {
  VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
}
const healthy = () =>
  Response.json({ disable_signup: false, mailer_autoconfirm: false, external: { email: true } })

test('account checks require a publishable key and never send it to another host', async () => {
  const noNetwork = () => assert.fail('unexpected network call')
  assert.match(await checkWorkspace({}, noNetwork), /Guest-only/)
  await assert.rejects(
    checkWorkspace(
      { ...env, VITE_SUPABASE_URL: 'https://test.supabase.co.example.org' },
      noNetwork,
    ),
    /hosted/,
  )
  await assert.rejects(
    checkWorkspace({ ...env, VITE_SUPABASE_PUBLISHABLE_KEY: 'invalid' }, noNetwork),
    /publishable/,
  )
})
test('preflight checks auth and zero-row access without issuing mutations', async () => {
  const paths = []
  const status = await checkWorkspace(env, async (url, options) => {
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.apikey, env.VITE_SUPABASE_PUBLISHABLE_KEY)
    if (url.pathname === '/auth/v1/settings') return healthy()
    assert.equal(url.searchParams.get('limit'), '0')
    paths.push(url.pathname)
    return Response.json({ code: '42501' }, { status: 401 })
  })
  assert.match(status, /confirmation required/)
  assert.deepEqual(paths, [
    '/rest/v1/workflow_snapshots',
    '/rest/v1/run_summaries',
    '/rest/v1/snapshot_shares',
    '/rest/v1/daily_workflows',
  ])
  assert.ok(!status.includes(env.VITE_SUPABASE_PUBLISHABLE_KEY))
})
test('a public table, unknown relation or invalid key fails the release check', async () => {
  for (const status of [200, 401, 404]) {
    const request = async (url) =>
      url.pathname === '/auth/v1/settings' ? healthy() : Response.json({}, { status })
    await assert.rejects(checkWorkspace(env, request), /Expected denied/)
  }
  await assert.rejects(
    checkWorkspace(env, async () => Response.json({}, { status: 401 })),
    /Auth settings/,
  )
})

test('daily verifier is only sent to the private readiness check, never to the client', async () => {
  const secret = crypto.randomUUID()
  const probe = async (url, options) => {
    if (url.pathname === '/rest/v1/rpc/daily_ready')
      return Response.json(options.headers['x-flowforge-runner'] === secret)
    assert.ok(!options.headers['x-flowforge-runner'])
    if (url.pathname === '/auth/v1/settings') return healthy()
    return Response.json({ code: '42501' }, { status: 401 })
  }
  const status = await checkWorkspace({ ...env, CRON_SECRET: secret }, probe)
  assert.ok(!status.includes(secret))
  await assert.rejects(
    checkWorkspace({ ...env, CRON_SECRET: crypto.randomUUID() }, probe),
    /authorization check/,
  )
  await assert.rejects(checkWorkspace({ ...env, VERCEL_ENV: 'production' }, probe), /secret/)
})
