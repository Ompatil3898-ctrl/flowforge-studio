import { useEffect, useState } from 'react'
import { Cloud, ShieldCheck, RefreshCw } from 'lucide-react'
import { execute } from '../engine/flow.mjs'
import type { Account } from './Account'
import { encodeWorkflow, type Graph, type Sheet } from './model'

type Props = { account?: Account; graph: Graph; sheet: Sheet | null }
type Entry = {
  id: string
  name: string
  claimed_on: string | null
  completed_at: string | null
  last_result: { success: boolean; counts: number[] } | null
}
const stamp = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
})

export default function Daily({ account, graph, sheet }: Props) {
  const client = account?.client
  const owner = account?.userId
  const [entry, setEntry] = useState<Entry | null>()
  const [version, refresh] = useState(0)
  const [accepted, consent] = useState(false)
  const [pending, wait] = useState(false)
  const [confirm, ask] = useState(false)
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  useEffect(() => {
    if (!client || !owner) return
    let active = true
    setEntry(undefined)
    fail('')
    async function read() {
      const result = await client!
        .from('daily_workflows')
        .select('id,name,claimed_on,completed_at,last_result')
        .eq('owner_id', owner!)
        .limit(1)
      if (!active) return
      if (result.error) throw Error()
      setEntry(result.data[0] ?? null)
    }
    void read().catch(() => {
      if (active) fail('Could not read your schedule. Refresh to retry.')
    })
    return () => {
      active = false
    }
  }, [client, owner, version])
  async function change() {
    if (!client || !owner || pending || entry === undefined) return
    if (!entry && (!accepted || !sheet)) return
    if (entry && !confirm) {
      ask(true)
      return
    }
    wait(true)
    fail('')
    notify('')
    try {
      const { data, error } = await client.auth.getSession()
      if (error || data.session?.user.id !== owner) throw Error('Session changed. Sign in again.')
      if (entry) {
        const result = await client
          .from('daily_workflows')
          .delete()
          .eq('owner_id', owner)
          .eq('id', entry.id)
          .select('id')
        if (result.error || !result.data?.length)
          throw Error('Could not stop this schedule. Refresh to check its status.')
        notify('Schedule stopped and stored input removed. Run history is unchanged.')
      } else if (sheet) {
        const clean: Graph = JSON.parse(encodeWorkflow(graph)).graph
        const payload = {
          columns: sheet.columns,
          rows: sheet.rows,
          nodes: clean.steps,
          links: clean.links,
        }
        if (new Blob([JSON.stringify(payload)]).size > 196608)
          throw Error('Reduce the CSV size for daily runs. This tab can still run larger files.')
        execute(payload)
        const result = await client
          .from('daily_workflows')
          .insert({ owner_id: owner, name: graph.name, payload })
        if (result.error) {
          if (result.error.code === '23505')
            throw Error('This account already has a daily run. Refresh to manage it.')
          if (result.error.code === '23514')
            throw Error('The stored workflow exceeds the cloud limit. Try a smaller CSV.')
          if (result.error.message.includes('Daily slots full'))
            throw Error('All daily slots are in use. You can still run in this tab.')
          throw Error('Could not save the schedule. Refresh to check its status.')
        }
        notify('Daily run enabled. You can close this tab.')
      }
      consent(false)
      ask(false)
      refresh((n) => n + 1)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Cloud request failed. Try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <section className="daily">
      <div className="draft-card">
        <div className="draft-info">
          <div className="draft-mark">
            <Cloud size={20} />
          </div>
          <div>
            <small>Once a day · India time</small>
            <strong>9:30 PM – 10:29 PM IST</strong>
          </div>
        </div>
        {owner && (
          <button
            type="button"
            className="ico"
            title="Refresh daily run"
            disabled={pending}
            onClick={() => {
              ask(false)
              notify('')
              refresh((n) => n + 1)
            }}
          >
            <RefreshCw />
          </button>
        )}
      </div>
      <p>
        Runs on the server even with this tab closed. One fixed copy per account. Edits in the
        canvas do not change it.{' '}
        {sheet?.live && 'Daily cloud saves the current rows. For fresh GitHub data, use This tab.'}
      </p>
      {message && (
        <div className="dash-feedback" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="dash-alert" role="alert">
          {error}
        </div>
      )}
      {!owner ? (
        <p>
          Sign in from <b>My workspace</b> to manage daily runs. Save or export your guest draft
          first.
        </p>
      ) : entry === undefined ? (
        !error && <p>Checking schedule…</p>
      ) : entry ? (
        <>
          <div className="daily-status">
            <small>Active daily workflow</small>
            <strong>{entry.name}</strong>
            {entry.completed_at && entry.last_result ? (
              <>
                <small>Last run · {stamp.format(new Date(entry.completed_at))} IST</small>
                <span>
                  {entry.last_result.success
                    ? 'Output row counts · ' + entry.last_result.counts.join(' / ')
                    : 'Last run failed. Test your workflow before replacing it.'}
                </span>
              </>
            ) : (
              <small>
                {entry.claimed_on
                  ? 'Run claimed. No completion recorded yet.'
                  : 'Waiting for the first run.'}
              </small>
            )}
          </div>
          <p>
            Stopping removes the private input copy. A run already in progress can finish
            processing.
          </p>
          <button type="button" className="btn danger" disabled={pending} onClick={change}>
            {confirm ? 'Confirm stop and remove input' : 'Stop daily run'}
          </button>
          {confirm && (
            <button type="button" className="subtle" onClick={() => ask(false)} disabled={pending}>
              Keep running
            </button>
          )}
        </>
      ) : (
        <>
          <div className="daily-status">
            <small>Current workflow</small>
            <strong>{graph.name}</strong>
            <small>
              {sheet
                ? sheet.rows.length.toLocaleString() + ' rows · maximum 192 KiB stored'
                : 'Choose a CSV first.'}
            </small>
          </div>
          <p>
            Use non-sensitive data only. Daily runs retain output counts and a run summary. Output
            rows are discarded.
          </p>
          <label className="consent">
            <input
              type="checkbox"
              checked={accepted}
              disabled={pending || !sheet}
              onChange={(e) => consent(e.target.checked)}
            />
            Store a private copy of these rows and workflow rules until I stop this daily run.
          </label>
          <button
            type="button"
            className="btn primary w-full"
            disabled={!accepted || pending || !sheet}
            onClick={change}
          >
            <ShieldCheck size={16} />
            {pending ? 'Saving…' : 'Enable daily run'}
          </button>
        </>
      )}
    </section>
  )
}
