import { formatFor } from './exports'
import { isFeed } from './sources'
import { useEffect, useMemo, useState } from 'react'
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
  Search,
  X,
} from 'lucide-react'
import { type Graph, type Sheet, type Run, download, searchRows } from './model'
function routingSummary({ bands, routed, neighbors }: Run['trace'][number]) {
  if ('case1' in routed)
    return `Case 1 (${routed.case1}) · Case 2 (${routed.case2}) · Other (${routed.other})`
  if (neighbors) return '3-NN · Flagged ' + routed.yes + ' · Typical ' + routed.no
  if (bands) return `High ≥ ${bands.highMin} (${routed.yes}) · Low ≤ ${bands.lowMax} (${routed.no})`
  return (
    Object.entries(routed)
      .map(([port, count]) => `${port} ${count}`)
      .join(' · ') || 'Collected'
  )
}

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
  const [query, setQuery] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    setPage(0)
    setQuery(null)
  }, [sheet, run, tab])
  const title = (id: string) => graph.steps.find((n) => n.id === id)?.name || 'Output'
  const current = run?.results.find((r) => r.id === tab)
  const input = graph.steps.find((n) => n.id === 'input')!
  const kind = graph.steps.find((n) => n.id === current?.id)?.kind
  const format = formatFor(kind || 'output')
  const fileType = input.kind === 'jsonInput' ? 'JSON' : 'CSV'
  const columns = current?.columns ?? sheet?.columns ?? []
  const rows = current?.rows ?? sheet?.rows ?? []
  const log = tab === 'trace' && run
  const matches = useMemo(() => searchRows(rows, query ?? ''), [rows, query])
  const pages = Math.ceil(matches.length / 25)
  const filtering = Boolean(query?.trim())
  function search(value: string | null) {
    setPage(0)
    setQuery(value)
  }
  return (
    <section
      className={'preview ' + (expanded ? 'expanded' : '') + (tab === '' ? ' collapsed' : '')}
    >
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
          {sheet && tab && !log && (
            <button
              className="ico"
              title="Search rows"
              aria-pressed={query !== null}
              onClick={() => search(query === null ? '' : null)}
            >
              <Search />
            </button>
          )}
          {current && sheet ? (
            <button
              className="subtle"
              title={filtering ? 'Download matching rows' : 'Download ' + format}
              disabled={!matches.length && filtering}
              onClick={() =>
                download(
                  columns,
                  matches.map((m) => m.cells),
                  title(current.id) + (filtering ? '-matches' : ''),
                  kind,
                )
              }
            >
              <Download />
              <span>{filtering ? 'Export matches' : 'Export ' + format}</span>
            </button>
          ) : (
            !log && (
              <button
                className="subtle"
                disabled={busy}
                title={isFeed(input) ? 'GitHub source' : 'Upload ' + fileType}
                onClick={upload}
              >
                <Upload />
                <span>{isFeed(input) ? 'GitHub source' : 'Upload ' + fileType}</span>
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
      {query !== null && !log && sheet && tab && (
        <div className="row-search">
          <Search size={14} />
          <input
            autoFocus
            type="search"
            aria-label="Search all columns"
            placeholder="Search all columns"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                search(null)
              }
            }}
          />
          <span role="status">
            {matches.length} of {rows.length}
          </span>
          <button className="ico" title="Close search" onClick={() => search(null)}>
            <X />
          </button>
        </div>
      )}
      {tab && (
        <div key={JSON.stringify([tab, page, query])} className="table-scroll">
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
                    <td>{routingSummary(t)}</td>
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
              {isFeed(input)
                ? 'Select GitHub source to load data'
                : 'Reopen your ' + fileType + ' to continue'}
            </button>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  {columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matches.slice(page * 25, page * 25 + 25).map(({ cells: r, number }) => (
                  <tr key={number}>
                    <td className="num">{number}</td>
                    {r.map((c, j) => (
                      <td key={j} title={c}>
                        {c || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
                {!matches.length && (
                  <tr>
                    <td colSpan={columns.length + 1}>
                      {filtering ? 'No matching rows.' : 'No rows reached this output.'}
                    </td>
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
