import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CircleX,
  Cloud,
  Clock3,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  LogIn,
  Save,
  Search,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import type { Graph } from './model'
import type { Collection, Workspace } from './workspace'
import AccountPanel, { type Account } from './Account'
import Team from './Team'
import './dashboard.css'

type View = 'team' | 'snapshots' | 'runs' | 'account'
type Props = {
  runRevision: number
  workspace: Workspace
  graph: Graph
  account?: Account
  initialView: View
  restore: (graph: Graph) => void
  close: () => void
  templates: () => void
}
const when = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})
const describe = (s: string) => when.format(new Date(s))

export default function Dashboard({
  workspace,
  runRevision,
  graph,
  account,
  initialView,
  restore,
  close,
  templates,
}: Props) {
  const [collection, setCollection] = useState<Collection>()
  const [view, setView] = useState<View>(initialView)
  const [query, setQuery] = useState('')
  const [action, setAction] = useState<string>()
  const [pending, setPending] = useState(false)
  const [issue, setIssue] = useState('')
  const [feedback, setFeedback] = useState('')
  const [refresh, setRefresh] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const cloud = Boolean(account?.userId)
  const { snapshots = [], runs = [] } = collection ?? {}
  const successes = runs.filter((run) => run.success).length
  const matches = snapshots.filter((item) =>
    item.document.graph.name.toLowerCase().includes(query.trim().toLowerCase()),
  )
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  useEffect(() => {
    let active = true
    function load() {
      workspace
        .list()
        .then((data) => {
          if (active) {
            setCollection(data)
            setIssue('')
          }
        })
        .catch((error) => {
          if (active) setIssue(error.message || 'Cannot load this workspace.')
        })
    }
    load()
    window.addEventListener('storage', load)
    return () => {
      active = false
      window.removeEventListener('storage', load)
    }
  }, [workspace, refresh, runRevision])
  async function change(write: () => Promise<void>, confirmation: string) {
    if (pending) return
    setPending(true)
    setFeedback('')
    setIssue('')
    try {
      await write()
      setQuery('')
      setAction(undefined)
      setFeedback(confirmation)
      setRefresh((f) => f + 1)
    } catch (e) {
      setIssue((e as Error).message || 'Could not save the change.')
    } finally {
      setPending(false)
    }
  }
  function switchView(next: View) {
    setAction(undefined)
    setFeedback('')
    setQuery('')
    setView(next)
  }
  function confirm(id: string, title: string, write: () => Promise<void>, done: string) {
    return action === id ? (
      <div className="confirm-save">
        <button className="btn" disabled={pending} onClick={() => setAction(undefined)}>
          Cancel
        </button>
        <button className="btn danger" disabled={pending} onClick={() => change(write, done)}>
          Confirm delete
        </button>
      </div>
    ) : (
      <button
        className={id === 'runs' ? 'subtle' : 'ico'}
        title={title}
        aria-label={title}
        disabled={pending}
        onClick={() => setAction(id)}
      >
        <Trash2 size={15} />
        {id === 'runs' ? 'Clear history' : ''}
      </button>
    )
  }
  return (
    <dialog
      className="dialog dashboard"
      ref={dialog}
      aria-label="My workspace"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) close()
      }}
    >
      <div className="dashboard-body">
        <div className="dialog-head">
          <div>
            <div className="workspace-location">
              {cloud ? <Cloud size={14} /> : <HardDrive size={14} />}
              {cloud ? 'Private cloud' : 'This browser'}
            </div>
            <h2>My workspace</h2>
          </div>
          <div className="dash-actions">
            {account && (
              <button className="subtle" disabled={pending} onClick={() => switchView('account')}>
                <LogIn size={16} />
                {cloud ? 'Account' : 'Sign in'}
              </button>
            )}
            <button className="ico" title="Close workspace" disabled={pending} onClick={close}>
              <X />
            </button>
          </div>
        </div>
        <div className="dash-tabs">
          <button
            aria-pressed={view === 'snapshots'}
            disabled={pending}
            onClick={() => switchView('snapshots')}
          >
            <FolderOpen size={15} />
            Saved <b>{snapshots.length}</b>
          </button>
          <button
            aria-pressed={view === 'runs'}
            disabled={pending}
            onClick={() => switchView('runs')}
          >
            <Clock3 size={15} />
            Run history <b>{runs.length}</b>
          </button>
          {cloud && (
            <button
              aria-pressed={view === 'team'}
              disabled={pending}
              onClick={() => switchView('team')}
            >
              Team
            </button>
          )}
          <button disabled={pending} onClick={templates}>
            <LayoutGrid size={15} />
            Templates
          </button>
        </div>
        {issue && view !== 'account' && (
          <div className="dash-alert" role="alert">
            {issue}
            <button className="subtle" onClick={() => setRefresh((n) => n + 1)}>
              Retry
            </button>
          </div>
        )}
        {feedback && (
          <div className="dash-feedback" role="status">
            <CheckCircle2 size={15} />
            {feedback}
          </div>
        )}
        {view === 'account' && account ? (
          <AccountPanel account={account} openGuest={() => switchView('snapshots')} />
        ) : !collection ? (
          !issue && <p>Opening workspace…</p>
        ) : view === 'team' && account?.userId ? (
          <Team account={account} restore={restore} snapshots={snapshots} />
        ) : view === 'snapshots' ? (
          <>
            <section className="draft-card">
              <div className="draft-info">
                <div className="draft-mark">
                  <Waypoints size={22} />
                </div>
                <div className="min-w-0">
                  <small>Current draft · {graph.steps.length} nodes</small>
                  <strong className="truncate">{graph.name}</strong>
                </div>
              </div>
              <button
                className="btn primary"
                disabled={pending}
                onClick={() =>
                  change(
                    () => workspace.save(graph),
                    cloud ? 'Saved to your account.' : 'Saved in this browser.',
                  )
                }
              >
                <Save size={15} />
                Save snapshot
              </button>
            </section>
            <p>
              Save the layout and rules as a new version. CSV rows and results stay out of
              snapshots. Open a snapshot to replace the draft or use Undo to return.
            </p>
            {snapshots.length > 0 && (
              <div className="dash-subhead">
                <span>{snapshots.length} of 40 saved</span>
                <label className="find-snapshot">
                  <Search size={15} />
                  <input
                    type="search"
                    value={query}
                    aria-label="Find a snapshot"
                    placeholder="Find a snapshot"
                    onChange={(e) => {
                      setAction(undefined)
                      setQuery(e.target.value)
                    }}
                  />
                </label>
              </div>
            )}
            {!matches.length && (
              <div className="dash-empty">
                <FolderOpen size={24} />
                {snapshots.length
                  ? 'No matching snapshots.'
                  : 'Your first snapshot will appear here.'}
              </div>
            )}
            {matches.map(({ id, document, created_at }) => {
              const g = document.graph
              return (
                <div key={id} className="snapshot-row">
                  <button
                    className="snapshot-main"
                    disabled={pending}
                    title={'Open ' + g.name}
                    onClick={() => restore(g)}
                  >
                    <ArrowUpRight size={17} />
                    <span className="min-w-0">
                      <strong className="truncate">{g.name}</strong>
                      <small>
                        {g.steps.length} nodes · {g.custom ? 'Reopen CSV' : 'Sample included'} ·{' '}
                        {describe(created_at)}
                      </small>
                    </span>
                  </button>
                  {confirm(id, 'Delete ' + g.name, () => workspace.remove(id), 'Snapshot deleted.')}
                </div>
              )
            })}
          </>
        ) : (
          <>
            <section className="run-summary" aria-label="Recent run totals">
              <div>
                <strong>{runs.length}</strong>
                <small>Recent runs</small>
              </div>
              <div>
                <strong className="green">{successes}</strong>
                <small>Passed</small>
              </div>
              <div>
                <strong>{runs.reduce((total, r) => total + r.rows, 0).toLocaleString()}</strong>
                <small>Input rows</small>
              </div>
            </section>
            <p>
              Last 30 runs {cloud ? 'in your account' : 'in this browser'}. Only the workflow name,
              time, trigger, input count and status are kept.
            </p>
            {!runs.length ? (
              <div className="dash-empty">
                <Clock3 size={24} />
                Run a workflow to see its history.
              </div>
            ) : (
              <div className="dash-subhead">
                <span>Newest first</span>
                {confirm(
                  'runs',
                  'Clear history',
                  () => workspace.clearHistory(),
                  'History cleared.',
                )}
              </div>
            )}
            {runs.map((r) => (
              <div className="snapshot-row run-row" key={r.id}>
                {r.success ? (
                  <CheckCircle2 size={17} className="green" />
                ) : (
                  <CircleX size={17} className="red" />
                )}
                <span className="min-w-0">
                  <strong className="truncate">{r.name}</strong>
                  <small>
                    {r.scheduled && 'Scheduled · '}
                    {r.success ? 'Success' : 'Failed'} · {r.rows} input{' '}
                    {r.rows === 1 ? 'row' : 'rows'}
                  </small>
                </span>
                <time dateTime={r.created_at}>{describe(r.created_at)}</time>
              </div>
            ))}
            <button className="subtle dash-return" onClick={close}>
              Back to editor <ChevronRight />
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
