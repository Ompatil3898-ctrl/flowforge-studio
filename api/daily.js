import { timingSafeEqual } from 'node:crypto'
import { execute } from '../engine/flow.mjs'

export function accepts(header, secret) {
  if (!secret || secret.length < 32 || typeof header !== 'string') return false
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(header)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// Each batch has at most four inputs. Return counts only, even on invalid workflow data.
export async function runDaily(call) {
  let recorded = 0
  for (let batch = 0; batch < 5; batch++) {
    const jobs = await call('daily_claim', {})
    if (!jobs.length) break
    const results = jobs.map(({ id, claimed_on, payload }) => {
      try {
        const run = execute(payload)
        return { id, claimed_on, success: true, counts: run.results.map((out) => out.rows.length) }
      } catch {
        return { id, claimed_on, success: false, counts: [] }
      }
    })
    recorded += await call('daily_finish', { results })
    if (jobs.length < 4) break
  }
  return recorded
}

export default async function daily(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).end()
  const {
    CRON_SECRET: secret,
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  } = process.env
  if (!accepts(req.headers.authorization, secret)) return res.status(401).end()
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key?.startsWith('sb_publishable_'))
    return res.status(503).end()
  try {
    const signal = AbortSignal.timeout(25000)
    const recorded = await runDaily(async (op, body) => {
      const reply = await fetch(url + '/rest/v1/rpc/' + op, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json', 'x-flowforge-runner': secret },
        body: JSON.stringify(body),
        redirect: 'error',
        signal,
      })
      if (!reply.ok) throw Error('Unable to access scheduled jobs')
      return reply.json()
    })
    return res.status(200).json({ recorded })
  } catch {
    return res.status(503).json({ error: 'Daily worker unavailable.' })
  }
}
