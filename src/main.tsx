import { createRoot } from 'react-dom/client'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import {
  AlarmClock,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock3,
  CloudOff,
  FolderOpen,
  PanelsTopLeft,
  LayoutGrid,
  LoaderCircle,
  PanelRightOpen,
  Pencil,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  Waypoints,
  X,
  Plus,
  FileSpreadsheet,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@xyflow/react/dist/style.css'
import './style.css'
import {
  downloadWorkflow,
  outputPorts,
  usesField,
  decodeWorkflow,
  parseFile,
  samples,
  template,
  type Sheet,
  type Graph,
  type Run,
  type Step,
} from './model'
import { fetchFeed, isFeed, parseRecords } from './sources'
import { columnsBefore } from './catalog'
import Timer, { describeTime } from './Timer'
import { afterRun, type Schedule } from './schedule'
import { execute as executeInBrowser, InputError } from '../engine/flow.mjs'
import Canvas from './Canvas'
import Inspector from './Inspector'
import Preview from './Preview'
import Dashboard from './Dashboard'
import { useAccount, type Account } from './Account'
import { deviceWorkspace, accountWorkspace } from './workspace'

type Snapshot = { graph: Graph; sheet: Sheet | null }
const storage = 'flowforge.studio.v1'
function starter(example = 0): Snapshot {
  return { graph: template(example), sheet: samples[example].sheet }
}
function readDraft(): Snapshot {
  try {
    const raw = localStorage.getItem(storage)
    if (raw) {
      const graph = decodeWorkflow(
        JSON.stringify({ format: 'flowforge/1', graph: JSON.parse(raw) }),
      )
      return { graph, sheet: graph.custom ? null : samples[graph.example].sheet }
    }
  } catch {
    /* storage can be disabled */
  }
  return starter()
}
type Notice = { text: string; bad?: boolean }
function App({ account, accountUnavailable }: { account?: Account; accountUnavailable?: boolean }) {
  const cloud = Boolean(account?.userId)
  const workspace = useMemo(
    () => (account?.userId ? accountWorkspace(account.client, account.userId) : deviceWorkspace()),
    [account?.userId, account?.client],
  )
  const [snap, setSnap] = useState(() => (cloud ? starter() : readDraft()))
  const { graph, sheet } = snap
  const [selected, select] = useState(() => (window.innerWidth > 900 ? 'rule' : ''))
  const [past, setPast] = useState<Snapshot[]>([])
  const [future, setFuture] = useState<Snapshot[]>([])
  const [saved, setSaved] = useState(true)
  const [tab, change] = useState('input')
  const [fit, refit] = useState(0)
  const [modal, setModal] = useState<
    'templates' | 'help' | 'history' | 'dashboard' | 'timer' | null
  >(null)
  const [run, setRun] = useState<Run | null>(null)
  const [busy, setBusy] = useState(false)
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const running = useRef(false)
  const [invalid, setInvalid] = useState<{ id?: string; message: string } | null>(null)
  const [notice, setNotice] = useState<Notice | null>(
    accountUnavailable ? { bad: true, text: 'Cloud unavailable. Using this browser only.' } : null,
  )
  const [renaming, rename] = useState(false)
  const [runRevision, setRunRevision] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const target = graph.steps.find((s) => s.id === selected)
  const small = () => window.innerWidth <= 900
  const error = (text: string) => setNotice({ text, bad: true })
  const source = graph.steps.find((s) => s.id === 'input')!
  const upload = () => (isFeed(source) ? select('input') : file.current?.click())
  const jsonInput = source.kind === 'jsonInput'
  async function connect() {
    if (busy || running.current) return
    running.current = true
    setBusy(true)
    setSchedule(null)
    try {
      const loaded = await fetchFeed(source)
      setPast((prev) => [...prev.slice(-39), snap])
      setFuture([])
      replace({ graph: { ...graph, custom: true }, sheet: { ...loaded, live: true } })
      setNotice({
        text: loaded.rows.length + ' public records loaded. Run to refresh and process.',
      })
      if (small()) select('')
    } catch (e) {
      error(
        e instanceof TypeError
          ? 'Cannot reach GitHub. Check the connection.'
          : (e as Error).message,
      )
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (cloud) return
    try {
      localStorage.setItem(storage, JSON.stringify(graph))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [graph, cloud])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), notice.bad ? 5500 : 3300)
    return () => clearTimeout(t)
  }, [notice])
  function replace(next: Snapshot, layoutOnly = false) {
    if (!layoutOnly) {
      setRun(null)
      setInvalid(null)
      change('input')
    }
    setSnap(next)
    setSchedule(null)
    setNotice(schedule ? { text: 'Schedule cancelled after a change.' } : null)
  }
  function commit(next: Snapshot, layoutOnly = false) {
    if (busy) return
    setPast((prev) => [...prev.slice(-39), snap])
    setFuture([])
    replace(next, layoutOnly)
  }
  const edit = (g: Graph, layoutOnly = false) => {
    const next = g.steps.find((s) => s.id === 'input')!
    const changed = source.kind !== next.kind || source.config?.repo !== next.config?.repo
    commit(
      { graph: changed ? { ...g, custom: true } : g, sheet: changed ? null : sheet },
      layoutOnly,
    )
  }
  function update(patch: Partial<Step>) {
    edit({ ...graph, steps: graph.steps.map((s) => (s.id === selected ? { ...s, ...patch } : s)) })
  }
  function remove() {
    edit({
      ...graph,
      steps: graph.steps.filter((s) => s.id !== selected),
      links: graph.links.filter((l) => l.from !== selected && l.to !== selected),
    })
    select('')
  }
  function undo(redo = false) {
    const to = redo ? future : past
    if (!to.length || busy) return
    replace(to[to.length - 1])
    if (redo) {
      setFuture(to.slice(0, -1))
      setPast([...past, snap])
    } else {
      setPast(to.slice(0, -1))
      setFuture([...future, snap])
    }
    refit((x) => x + 1)
  }
  const workflowFile = useRef<HTMLInputElement>(null)
  function exportGraph() {
    try {
      downloadWorkflow(graph)
    } catch (e) {
      setModal(null)
      error((e as Error).message)
    }
  }
  async function importGraph(f: File) {
    try {
      if (f.size > 128 * 1024) throw Error('Workflow files must be under 128 KiB.')
      const next = decodeWorkflow(await f.text())
      commit({ graph: next, sheet: next.custom ? null : samples[next.example].sheet })
      select(small() ? '' : (next.steps.find((s) => outputPorts(s.kind).length > 1)?.id ?? 'input'))
      refit((v) => v + 1)
      setNotice({
        text: next.custom ? 'Workflow loaded. Reopen your CSV to run.' : 'Workflow loaded.',
      })
    } catch (e) {
      error((e as Error).message)
    } finally {
      setModal(null)
    }
  }
  function load(index: number, blank = false) {
    const next = starter(index)
    if (blank)
      next.graph = {
        ...next.graph,
        name: 'New workflow',
        steps: next.graph.steps.slice(0, 1),
        links: [],
        custom: true,
      }
    if (blank) next.sheet = null
    commit(next)
    select(isFeed(next.graph.steps[0]) ? 'input' : small() ? '' : blank ? 'input' : 'rule')
    setModal(null)
    refit((v) => v + 1)
  }
  function swapData(next: Sheet, custom: boolean) {
    const defaults = custom ? [] : template(graph.example).steps
    const steps = graph.steps.map((s) => {
      if (!usesField(s.kind) || columnsBefore(graph, s.id, next.columns).includes(s.field ?? ''))
        return s
      const original = defaults.find((step) => step.id === s.id && step.kind === s.kind)
      return { ...s, field: original?.field ?? '' }
    })
    commit({ graph: { ...graph, steps, custom }, sheet: next })
    const missing = steps.find((s) => s.field === '')
    if (missing) select(missing.id)
    else if (small()) select('')
    setNotice({
      text: missing ? 'CSV loaded. Select a column for your rule.' : next.filename + ' loaded.',
    })
  }
  async function readFile(f: File) {
    try {
      if (f.size > 300_000) throw Error('Choose a file up to 300 KB.')
      const parsed = (jsonInput ? parseRecords : parseFile)(await f.text(), f.name)
      swapData(parsed, true)
    } catch (e) {
      error((e as Error).message)
    }
  }
  async function execute(scheduled = false) {
    if (running.current || busy) return
    if (!sheet) {
      select('input')
      return error(
        isFeed(source)
          ? 'Load public data first.'
          : jsonInput
            ? 'Choose a JSON file first.'
            : 'Choose a CSV file first.',
      )
    }
    running.current = true
    setBusy(true)
    setInvalid(null)
    setNotice(null)
    setRun(null)
    change('input')
    const item = { name: graph.name, rows: sheet.rows.length }
    let success = false
    try {
      let current = sheet
      if (sheet.live && isFeed(source)) {
        try {
          current = { ...(await fetchFeed(source)), live: true }
          setSnap({ graph, sheet: current })
          item.rows = current.rows.length
        } catch (e) {
          throw new InputError(
            e instanceof TypeError ? 'GitHub is unavailable. Try again.' : (e as Error).message,
            'input',
          )
        }
      }
      const payload = {
        rows: current.rows,
        columns: current.columns,
        nodes: graph.steps,
        links: graph.links,
      }
      let data: Run
      if (scheduled) {
        data = executeInBrowser(payload)
      } else {
        const res = await fetch('/api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        })
        const body = await res.json()
        if (!res.ok) {
          const problem = new InputError(body.error || 'Could not process this workflow.')
          problem.nodeId = body.nodeId
          throw problem
        }
        data = body
      }
      success = true
      setRun(data)
      change(data.results[0].id)
      if (small()) select('')
      setNotice({
        text:
          (scheduled ? 'Scheduled run complete' : 'Run complete') +
          ' · ' +
          item.rows +
          (item.rows === 1 ? ' row processed' : ' rows processed'),
      })
    } catch (problem) {
      if (scheduled) setSchedule(null)
      if (problem instanceof InputError) {
        if (problem.nodeId) select(problem.nodeId)
        setInvalid({ id: problem.nodeId, message: problem.message })
        error((scheduled ? 'Schedule stopped. ' : '') + problem.message)
      } else
        error(
          scheduled
            ? 'Schedule stopped. Try running manually.'
            : 'Run unavailable. Check your connection and try again.',
        )
    } finally {
      running.current = false
      setBusy(false)
      void workspace
        .record({ ...item, success, scheduled })
        .then(() => setRunRevision((r) => r + 1))
        .catch(() =>
          error((success ? 'Run complete.' : 'Run failed.') + ' Could not save to run history.'),
        )
    }
  }
  const fire = useEffectEvent((planned: Schedule) => {
    const now = Date.now()
    if (schedule !== planned || running.current || busy || planned.at > now) return
    setSchedule(afterRun(planned, now))
    void execute(true)
  })
  useEffect(() => {
    if (!schedule || busy) return
    let timeout: number
    function tick(planned: Schedule) {
      const delay = planned.at - Date.now()
      if (delay > 0) timeout = window.setTimeout(() => tick(planned), Math.min(delay, 30000))
      else fire(planned)
    }
    timeout = window.setTimeout(() => tick(schedule), 0)
    return () => clearTimeout(timeout)
  }, [schedule, busy])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal === 'dashboard' || modal === 'history' || modal === 'timer') return
      if (e.key === 'Escape') {
        if (modal) setModal(null)
        else if (renaming) rename(false)
        else select('')
      }
      if (modal || (e.target as HTMLElement).matches('input,select,textarea')) return
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          undo(e.shiftKey)
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          void execute()
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <main>
      <header className="main-head">
        <div className="brand">
          <img src="/forge.svg" alt="" />
          FlowForge
        </div>
        <span className="divider desktop" />
        <button className="crumb desktop" disabled={busy} onClick={() => setModal('dashboard')}>
          <FolderOpen size={16} />
          My workspace
        </button>
        <ChevronRight size={15} className="desktop faint" />
        {renaming ? (
          <input
            className="rename"
            aria-label="Workflow name"
            autoFocus
            defaultValue={graph.name}
            maxLength={54}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const v = e.target.value.trim()
              if (v && v !== graph.name) edit({ ...graph, name: v }, true)
              rename(false)
            }}
          />
        ) : (
          <button
            className="name"
            disabled={busy}
            title="Rename workflow"
            onClick={() => rename(true)}
          >
            <span className="truncate">{graph.name}</span>
            <Pencil size={13} />
          </button>
        )}
        <div
          className="save-state desktop"
          title={
            cloud
              ? 'Use My workspace to save a private snapshot.'
              : saved
                ? 'Workflow configuration saved in this browser. Uploaded rows stay in memory only.'
                : 'Browser storage disabled'
          }
        >
          {cloud ? (
            <button className="subtle" disabled={busy} onClick={() => setModal('dashboard')}>
              <Save />
              Save to account
            </button>
          ) : saved ? (
            <>
              <Check size={14} />
              Draft on device
            </>
          ) : (
            <>
              <CloudOff size={14} />
              Unsaved
            </>
          )}
        </div>
        <div className="actions">
          <button
            className="ico"
            title="Undo (Ctrl Z)"
            aria-label="Undo"
            disabled={!past.length || busy}
            onClick={() => undo()}
          >
            <Undo2 />
          </button>
          <button
            className="ico"
            title="Redo (Ctrl Shift Z)"
            aria-label="Redo"
            disabled={!future.length || busy}
            onClick={() => undo(true)}
          >
            <Redo2 />
          </button>
          <span className="divider" />
          <button
            className="primary btn"
            disabled={busy}
            onClick={() => void execute()}
            title="Run workflow (Ctrl Enter)"
          >
            {busy ? (
              <LoaderCircle className="animate-spin" size={15} />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
            {busy ? (
              'Running…'
            ) : (
              <>
                Run<span className="desktop"> workflow</span>
              </>
            )}
          </button>
        </div>
      </header>
      <div className="workspace">
        <nav aria-label="Workspace">
          <button
            className={'ico ' + (!modal ? 'current' : '')}
            title="Workflow editor"
            onClick={() => {
              setModal(null)
              refit((v) => v + 1)
            }}
          >
            <Waypoints />
          </button>
          <button
            className="ico"
            title="My workspace"
            disabled={busy}
            onClick={() => setModal('dashboard')}
          >
            <PanelsTopLeft />
          </button>
          <button className="ico" title="Templates" onClick={() => setModal('templates')}>
            <LayoutGrid />
          </button>
          <button
            className="ico"
            title="Run history"
            disabled={busy}
            onClick={() => setModal('history')}
          >
            <Clock3 />
          </button>
          <button
            className={'ico' + (schedule ? ' armed' : '')}
            title={schedule ? 'Scheduled for ' + describeTime(schedule.at) : 'Schedule workflow'}
            aria-label="Schedule workflow"
            aria-pressed={!!schedule}
            disabled={busy}
            onClick={() => setModal('timer')}
          >
            <AlarmClock />
          </button>
          <button
            className="ico mobile"
            title={
              isFeed(source) ? 'GitHub source' : jsonInput ? 'Choose JSON file' : 'Choose CSV file'
            }
            disabled={busy}
            onClick={upload}
          >
            <FileSpreadsheet />
          </button>
          <button className="ico help" title="Help" onClick={() => setModal('help')}>
            <CircleHelp />
          </button>
        </nav>
        <div className="center">
          <ReactFlowProvider>
            <Canvas
              graph={graph}
              sheet={sheet}
              selected={selected}
              run={run}
              busy={busy}
              edit={edit}
              select={(id) => {
                select(id)
                if (run?.results.some((r) => r.id === id)) change(id)
                else if (id === 'input') change('input')
              }}
              fitToken={fit}
              invalid={invalid?.id}
              error={error}
            />
          </ReactFlowProvider>
          {!target && (
            <button
              className="ico reopen"
              title="Open inspector"
              onClick={() =>
                select(graph.steps.find((s) => outputPorts(s.kind).length > 1)?.id || 'input')
              }
            >
              <PanelRightOpen />
            </button>
          )}
          <Preview
            graph={graph}
            sheet={sheet}
            run={run}
            tab={tab}
            change={change}
            upload={upload}
            busy={busy}
          />
        </div>
        {target && (
          <>
            <button
              aria-label="Dismiss inspector"
              className="backdrop mobile"
              onClick={() => select('')}
            />
            <Inspector
              step={target}
              connect={() => void connect()}
              columns={columnsBefore(graph, target.id, sheet?.columns ?? [])}
              sheet={sheet}
              run={run}
              busy={busy}
              update={update}
              remove={remove}
              close={() => select('')}
              upload={upload}
              custom={graph.custom}
              reset={() => swapData(samples[graph.example].sheet, false)}
              error={invalid?.id === selected ? invalid.message : undefined}
            />
          </>
        )}
      </div>
      <input
        hidden
        type="file"
        accept={jsonInput ? '.json,application/json' : '.csv,text/csv'}
        aria-label={jsonInput ? 'Upload JSON file' : 'Upload CSV file'}
        ref={file}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void readFile(f)
        }}
      />
      {notice && (
        <div role="status" className={'toast ' + (notice.bad ? 'bad' : '')}>
          {notice.bad ? <CircleX size={18} /> : <CircleCheck size={18} />}
          {notice.text}
          <button className="ico" title="Dismiss" onClick={() => setNotice(null)}>
            <X />
          </button>
        </div>
      )}
      {modal === 'timer' ? (
        <Timer
          active={schedule}
          sheet={sheet}
          graph={graph}
          account={account}
          close={() => setModal(null)}
          save={(next) => {
            setSchedule(next)
            setModal(null)
            setNotice({
              text: next ? 'Scheduled for ' + describeTime(next.at) : 'Schedule cancelled.',
            })
          }}
        />
      ) : modal === 'dashboard' || modal === 'history' ? (
        <Dashboard
          workspace={workspace}
          runRevision={runRevision}
          graph={graph}
          account={account}
          initialView={modal === 'history' ? 'runs' : 'snapshots'}
          restore={(next) => {
            commit({ graph: next, sheet: next.custom ? null : samples[next.example].sheet })
            select(
              small()
                ? ''
                : (next.steps.find((step) => outputPorts(step.kind).length > 1)?.id ?? 'input'),
            )
            refit((v) => v + 1)
            setModal(null)
            setNotice({
              text: next.custom
                ? 'Snapshot restored. Reopen your CSV to run.'
                : 'Snapshot restored.',
            })
          }}
          close={() => setModal(null)}
          templates={() => setModal('templates')}
        />
      ) : (
        modal && (
          <div className="overlay" onClick={() => setModal(null)}>
            <section
              role="dialog"
              aria-modal="true"
              aria-label={modal}
              className="dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="dialog-head">
                <h2>{modal === 'templates' ? 'Workflow templates' : 'Using FlowForge'}</h2>
                <button
                  className="ico"
                  autoFocus
                  title="Close dialog"
                  onClick={() => setModal(null)}
                >
                  <X />
                </button>
              </div>
              {modal === 'templates' ? (
                <>
                  <p>
                    Start with a template or choose an input from Add node. This replaces the
                    current draft. Undo restores it during this session.
                  </p>
                  <div className="flex gap-2">
                    <button className="btn flex-1" disabled={busy} onClick={exportGraph}>
                      Export workflow
                    </button>
                    <button
                      className="btn flex-1"
                      disabled={busy}
                      onClick={() => workflowFile.current?.click()}
                    >
                      Import workflow
                    </button>
                  </div>
                  <input
                    hidden
                    ref={workflowFile}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Open workflow JSON"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void importGraph(f)
                    }}
                  />
                  <p>
                    Workflow JSON includes rules and field names. CSV rows and results stay out of
                    the file.
                  </p>
                  <details className="api-note">
                    <summary>Run from another app</summary>
                    <p>
                      Export this workflow. POST JSON to <code>/api/run</code> with{' '}
                      <code>workflow</code> set to the exported object and <code>records</code> set
                      to a flat array of objects. Each call uses the supplied data. No account or
                      token needed.
                    </p>
                  </details>
                  {samples.map((s, i) => (
                    <button
                      key={s.title}
                      className="list-item"
                      disabled={busy}
                      onClick={() => load(i)}
                    >
                      <s.icon />
                      <span>
                        <b>{s.title}</b>
                        <small>{s.note}</small>
                      </span>
                      <ChevronRight className="ml-auto" />
                    </button>
                  ))}
                  <button className="btn w-full mt-4" disabled={busy} onClick={() => load(0, true)}>
                    <Plus size={16} />
                    New workflow
                  </button>
                </>
              ) : (
                <>
                  <h3>
                    <Play />
                    Try the sample
                  </h3>
                  <p>
                    Run the preloaded workflow. The stipend rule sends 5 listings to Shortlist and 3
                    to Review later. Select a result tab to export its CSV. Stipends are monthly
                    amounts in rupees.
                  </p>
                  <h3>
                    <Waypoints />
                    Build your own
                  </h3>
                  <p>
                    Select a node to edit it. Drag from a right port to a left port to connect.
                    Select a wire and choose Insert to add an action in one step. Every path must
                    finish at a CSV, JSON or Markdown output. Tap an output port and then an input
                    port on touch screens.
                  </p>
                  <h3>
                    <Save />
                    Data and privacy
                  </h3>
                  <p>
                    {cloud
                      ? 'Use My workspace to save a snapshot before refreshing. Your private editor does not autosave.'
                      : 'One draft autosaves in this browser. Use My workspace to keep versions.'}{' '}
                    Snapshots include field names and rule values. The last 30 run summaries include
                    names, times, row counts and status. You can clear them in Run history. Manual
                    runs send rows to the API for processing. Reload clears the current input and
                    results. Daily cloud runs store a separate private copy of the input with your
                    consent. Stop the daily run to remove that copy.
                  </p>
                  <h3>
                    <RotateCcw />
                    Shortcuts
                  </h3>
                  <p>
                    Ctrl / ⌘ + Enter runs a workflow. Ctrl / ⌘ + Z undoes an edit. Add Shift to
                    redo. Escape closes a panel.
                  </p>
                </>
              )}
            </section>
          </div>
        )
      )}
    </main>
  )
}
function Studio() {
  const { ready, account, failed } = useAccount()
  if (!ready)
    return (
      <p role="status" className="empty">
        Opening FlowForge…
      </p>
    )
  // Never carry one user's editor, undo stack or imported data into another session.
  return <App key={account?.userId ?? 'guest'} account={account} accountUnavailable={failed} />
}
createRoot(document.getElementById('root')!).render(<Studio />)
