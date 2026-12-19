import { pathToFileURL } from 'node:url'

const tables = ['workflow_snapshots', 'run_summaries', 'snapshot_shares', 'daily_workflows']

// A read-only preflight. Never ask for a data row, user session or administrative key.
export async function checkWorkspace(env, request = fetch) {
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url && !key) return 'Guest-only build.'
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) || !key?.startsWith('sb_publishable_'))
    throw Error('Expected a hosted Supabase URL and a publishable key.')
  async function get(path, extra = {}) {
    try {
      return await request(new URL(path, url), {
        method: 'GET',
        headers: { apikey: key, Accept: 'application/json', ...extra },
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      })
    } catch {
      throw Error('Workspace network check failed. Check project availability.')
    }
  }
  const settings = await get('/auth/v1/settings')
  if (!settings.ok) throw Error('Supabase Auth settings unavailable (' + settings.status + ').')
  const auth = await settings.json().catch(() => ({}))
  if (typeof auth.mailer_autoconfirm !== 'boolean' || typeof auth.disable_signup !== 'boolean')
    throw Error('Unexpected Auth settings response.')
  const status = [
    'Email login ' + (auth.external?.email === true ? 'enabled' : 'unavailable'),
    'signup ' + (auth.disable_signup ? 'disabled' : 'enabled'),
    'confirmation ' + (auth.mailer_autoconfirm ? 'automatic' : 'required'),
  ].join(', ')
  for (const table of tables) {
    const response = await get('/rest/v1/' + table + '?select=*&limit=0')
    const code = (await response.json().catch(() => ({})))?.code
    if (![401, 403].includes(response.status) || code !== '42501')
      throw Error('Expected denied guest access for ' + table + ' (HTTP ' + response.status + ').')
  }
  if (env.VERCEL_ENV === 'production' || env.CRON_SECRET) {
    if (!env.CRON_SECRET || env.CRON_SECRET.length < 32)
      throw Error('Configure the daily runner secret.')
    const route = '/rest/v1/rpc/daily_ready'
    const guest = await get(route)
    if (!guest.ok || (await guest.json()) !== false)
      throw Error('Daily worker must deny guest requests.')
    const worker = await get(route, { 'x-flowforge-runner': env.CRON_SECRET })
    if (!worker.ok || (await worker.json()) !== true)
      throw Error('Daily worker authorization check failed.')
    console.log('Daily worker verified with a read-only check.')
  }
  return status + '. All four private tables denied guest reads.'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log('Workspace preflight: ' + (await checkWorkspace(process.env)))
  } catch (error) {
    console.error('Workspace preflight: ' + error.message)
    process.exitCode = 1
  }
}
