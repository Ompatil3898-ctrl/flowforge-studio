import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Download,
  Table2,
  Terminal,
  Check,
  ArrowRight,
  ArrowLeft,
  Upload,
  FolderOpen,
} from 'lucide-react'
import { type Graph, type Sheet, type Run, download } from './model'
type Props = {
  graph: Graph
  sheet: Sheet | null
  run: Run | null
  tab: string
  change: (s: string) => void
  upload: () => void
  busy: boolean
}
export default function Preview({ graph, sheet, run, tab, change, upload, busy }: Props) {
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    setPage(0)
  }, [sheet, run, tab])
  const title = (id: string) => graph.steps.find((n) => n.id === id)?.name || 'Output'
  const current = run?.results.find((r) => r.id === tab)
  const rows = current?.rows ?? sheet?.rows ?? []
  const log = tab === 'trace' && run
  const pages = Math.ceil(rows.length / 25)
  return (
    <section className={'preview ' + (expanded ? 'expanded' : '') + (tab === '' ? ' collapsed' : '')}>
      <div className="preview-bar">
        <div className="tabs">
          <button className={tab === 'input' ? 'selected' : ''} onClick={() => change('input')}>
            <Table2 size={15} />
            Input <small>{sheet?.rows.length || 0}</small>
          </button>
          {run?.results.map((r) => (
            <button
              key={r.id}
              className={tab === r.id ? 'selected' : ''}
              onClick={() => change(r.id)}
            >
              {title(r.id)} <small>{r.rows.length}</small>
            </button>
          ))}
          {run && (
            <button className={log ? 'selected' : ''} onClick={() => change('trace')}>
              <Terminal size={14} />
              Run log
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          {current && sheet ? (
            <button
              className="subtle"
              title="Download CSV"
              onClick={() => download(sheet.columns, rows, title(current.id))}
            >
              <Download />
              <span>Export CSV</span>
            </button>
          ) : (
            !log && (
              <button className="subtle" disabled={busy} title="Upload CSV" onClick={upload}>
                <Upload />
                <span>Upload CSV</span>
              </button>
            )
          )}
          {tab && (
            <button
              title={expanded ? 'Restore panel' : 'Expand panel'}
              className="ico expand"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <ChevronDown /> : <ChevronUp />}
            </button>
          )}
          <button
            className="ico"
            title={tab ? 'Hide panel' : 'Show panel'}
            onClick={() => {
              setExpanded(false)
              change(tab ? '' : 'input')
            }}
          >
            {tab ? <ChevronDown /> : <ChevronUp />}
          </button>
        </div>
      </div>
      {tab && (
        <div key={tab + page} className="table-scroll">
          {log ? (
            <table>
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Input rows</th>
                  <th>Routed rows</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {run.trace.map((t) => (
                  <tr key={t.id}>
                    <td>{title(t.id)}</td>
                    <td>{t.count}</td>
                    <td>
                      {Object.keys(t.routed).length
                        ? Object.entries(t.routed)
                            .map(([port, count]) => port + ' ' + count)
                            .join(' · ')
                        : 'Collected'}
                    </td>
                    <td>
                      <span className="green inline-flex items-center gap-1">
                        <Check size={14} />
                        Done
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : !sheet ? (
            <button className="empty" disabled={busy} onClick={upload}>
              <FolderOpen size={17} />
              Reopen your CSV to continue
            </button>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  {sheet.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * 25, page * 25 + 25).map((r, i) => (
                  <tr key={i}>
                    <td className="num">{page * 25 + i + 1}</td>
                    {r.map((c, j) => (
                      <td key={j} title={c}>
                        {c || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={sheet.columns.length + 1}>No rows reached this output.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}
      {tab && !log && pages > 1 && (
        <div className="pager">
          <button
            className="ico"
            title="Previous page"
            disabled={!page}
            onClick={() => setPage((p) => p - 1)}
          >
            <ArrowLeft />
          </button>{' '}
          Page {page + 1} / {pages}{' '}
          <button
            title="Next page"
            className="ico"
            disabled={page >= pages - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  )
}
