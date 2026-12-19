import { useEffect, useState, type FormEvent } from 'react'
import { Copy, Download, FileInput, Share2, Users, RefreshCw } from 'lucide-react'
import type { Account } from './Account'
import type { Version } from './workspace'
import { decodeWorkflow, downloadWorkflow, type Graph } from './model'

type Props = {
  account: Account
  snapshots: Version[]
  restore: (graph: Graph) => void
}
type Shared = { id: string; owner_id: string; graph: Graph }
type Grant = { recipient_id: string; slot: number }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const brief = (id: string) => id.slice(0, 8) + '…' + id.slice(-4)

export default function Team({ account, snapshots, restore }: Props) {
  const { client } = account
  const owner = account.userId!
  const [selection, select] = useState('')
  const snapshot = snapshots.find((s) => s.id === selection) ?? snapshots[0]
  const id = snapshot?.id
  const [recipient, setRecipient] = useState('')
  const [grants, setGrants] = useState<Grant[]>([])
  const [inbox, setInbox] = useState<Shared[]>([])
  const [reload, refresh] = useState(0)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, notify] = useState('')
  const [issue, fail] = useState('')
  useEffect(() => {
    let active = true
    setReady(false)
    fail('')
    setGrants([])
    setInbox([])
    async function fetchShares() {
      const [received, sent] = await Promise.all([
        client
          .from('workflow_snapshots')
          .select('id,owner_id,document')
          .neq('owner_id', owner)
          .order('created_at', { ascending: false })
          .limit(40),
        id
          ? client
              .from('snapshot_shares')
              .select('recipient_id,slot')
              .eq('owner_id', owner)
              .eq('snapshot_id', id)
              .order('slot')
          : Promise.resolve({ data: [], error: null }),
      ])
      if (!active) return
      if (received.error || sent.error) throw Error()
      const items: Shared[] = []
      for (const item of received.data) {
        try {
          items.push({
            id: item.id,
            owner_id: item.owner_id,
            graph: decodeWorkflow(JSON.stringify(item.document)),
          })
        } catch {
          fail('Skipped an invalid shared workflow.')
        }
      }
      setInbox(items)
      setGrants(sent.data)
      setReady(true)
    }
    void fetchShares().catch(() => {
      if (active) fail('Could not load team access. Refresh to retry.')
    })
    return () => {
      active = false
    }
  }, [client, id, owner, reload])
  async function edit(write: () => PromiseLike<{ error: unknown }>, done: string) {
    if (!ready || saving) return
    setSaving(true)
    notify('')
    fail('')
    try {
      const { data, error } = await client.auth.getSession()
      if (error || data.session?.user.id !== owner) throw Error()
      if ((await write()).error) throw Error()
      setRecipient('')
      notify(done)
      refresh((n) => n + 1)
    } catch {
      fail('Could not change access. Check the member ID, refresh and retry.')
    } finally {
      setSaving(false)
    }
  }
  function grant(e: FormEvent) {
    e.preventDefault()
    const member = recipient.trim().toLowerCase()
    if (!uuid.test(member) || member === owner)
      return fail('Enter another member’s full FlowForge ID.')
    if (grants.some((g) => g.recipient_id === member))
      return fail('Already shared with this member.')
    const slot = Array.from({ length: 10 }, (_, i) => i + 1).find(
      (n) => !grants.some((g) => g.slot === n),
    )
    if (!id || !slot) return fail('Choose a snapshot with fewer than 10 recipients.')
    void edit(
      () =>
        client
          .from('snapshot_shares')
          .insert({ owner_id: owner, snapshot_id: id, recipient_id: member, slot }),
      'Read access granted.',
    )
  }
  return (
    <section className="team">
      <div className="draft-card">
        <div className="draft-info">
          <div className="draft-mark">
            <Users size={20} />
          </div>
          <div className="min-w-0">
            <small>Your FlowForge ID</small>
            <code>{owner}</code>
          </div>
        </div>
        <button
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(owner)
              notify('Member ID copied.')
            } catch {
              notify('Select and copy the ID above.')
            }
          }}
        >
          <Copy size={15} />
          Copy ID
        </button>
      </div>
      <p>
        Send this ID to a teammate you trust. A shared snapshot includes names, rules and field
        names. Your CSV rows, results and history stay private.
      </p>
      {issue && (
        <div className="dash-alert" role="alert">
          {issue}
        </div>
      )}
      {message && (
        <div className="dash-feedback" role="status">
          {message}
        </div>
      )}
      {snapshot ? (
        <form onSubmit={grant}>
          <label>
            Share a saved version
            <select
              value={id}
              disabled={saving}
              onChange={(e) => {
                setReady(false)
                select(e.target.value)
                notify('')
              }}
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.document.graph.name} · {new Date(s.created_at).toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Teammate’s FlowForge ID
            <input
              required
              maxLength={40}
              placeholder="Paste the full member ID"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            />
          </label>
          <button className="btn primary" disabled={saving || !ready || grants.length === 10}>
            <Share2 size={15} />
            Grant read access
          </button>
          <p>
            Recipients can run and save their own copies. Revoking access stops future reads.
            Existing copies remain.
          </p>
          {grants.map((g) => (
            <div key={g.recipient_id} className="snapshot-row">
              <code>{g.recipient_id}</code>
              <button
                type="button"
                className="subtle danger"
                disabled={saving}
                onClick={() =>
                  edit(
                    () =>
                      client
                        .from('snapshot_shares')
                        .delete()
                        .eq('owner_id', owner)
                        .eq('snapshot_id', id)
                        .eq('recipient_id', g.recipient_id),
                    'Access revoked.',
                  )
                }
              >
                Revoke
              </button>
            </div>
          ))}
          <details className="team-export">
            <summary>Teammate without an account?</summary>
            <p>
              Download the selected version and review its rules and field names before sharing. CSV
              rows and run history stay out of the file. Anyone with the file can keep a copy. You
              cannot revoke it.
            </p>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => {
                fail('')
                try {
                  downloadWorkflow(snapshot.document.graph)
                } catch {
                  fail('Could not export this version. Refresh the workspace and try again.')
                }
              }}
            >
              <Download size={15} />
              Download selected version
            </button>
            <p>Open Templates → Import workflow to use the file as a guest.</p>
          </details>
        </form>
      ) : (
        <p>Save a snapshot to start sharing.</p>
      )}
      <div className="dash-subhead">
        <strong>Shared with me</strong>
        <button
          className="subtle"
          disabled={saving}
          onClick={() => {
            notify('')
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      {!inbox.length && ready && <p>No shared versions yet.</p>}
      {inbox.map((item) => (
        <div className="snapshot-row" key={item.id}>
          <button
            type="button"
            className="snapshot-main"
            disabled={saving}
            title={'Open copy of ' + item.graph.name}
            onClick={() => restore(item.graph)}
          >
            <FileInput size={17} />
            <span className="min-w-0">
              <strong className="truncate">{item.graph.name}</strong>
              <small title={item.owner_id}>From {brief(item.owner_id)} · Open a copy</small>
            </span>
          </button>
          <button
            className="subtle"
            disabled={saving}
            onClick={() =>
              edit(
                () =>
                  client
                    .from('snapshot_shares')
                    .delete()
                    .eq('recipient_id', owner)
                    .eq('snapshot_id', item.id),
                'Removed from your inbox.',
              )
            }
          >
            Leave
          </button>
        </div>
      ))}
    </section>
  )
}
