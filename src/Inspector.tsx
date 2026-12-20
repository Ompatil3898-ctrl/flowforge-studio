import ActionSettings from './ActionSettings'
import { formatFor } from './exports'
import { inputs, outputs } from '../engine/actions.mjs'
import { isFeed } from './sources'
import {
  FileUp,
  X,
  Trash2,
  SlidersHorizontal,
  Info,
  Download,
  RotateCcw,
  PanelRightClose,
} from 'lucide-react'
import {
  ops,
  usesField,
  specs,
  type Operator,
  type Sheet,
  type Step,
  type Run,
  download,
} from './model'
const rowCount = (n: number) => n + (n === 1 ? ' row' : ' rows')

type Props = {
  columns: string[]
  connect: () => void
  step: Step
  sheet: Sheet | null
  run: Run | null
  busy: boolean
  update: (s: Partial<Step>) => void
  remove: () => void
  close: () => void
  upload: () => void
  reset: () => void
  custom: boolean
  error?: string
}
export default function Inspector({
  step: s,
  columns,
  connect,
  sheet,
  run,
  busy,
  update,
  remove,
  close,
  upload,
  reset,
  custom,
  error,
}: Props) {
  const { icon: Icon, label, tone } = specs[s.kind]
  const trace = run?.trace.find((t) => t.id === s.id)
  const result = run?.results.find((r) => r.id === s.id)
  const isNumber = s.op === 'gte' || s.op === 'lt'
  return (
    <aside
      className={'inspector tone-' + (s.variant === 'no' ? 'peach' : tone)}
      aria-label="Node settings"
    >
      <div className="inspect-head">
        <SlidersHorizontal size={16} />
        Inspector
        <button className="ico ml-auto" title="Close inspector" onClick={close}>
          <PanelRightClose className="desktop" />
          <X className="mobile" />
        </button>
      </div>
      <div className="inspect-body">
        <div className="identity">
          <span className="glyph">
            <Icon size={22} />
          </span>
          <span>
            <b>{label}</b>
            <small>{specs[s.kind].hint}</small>
          </span>
        </div>
        {error && (
          <div className="inline-error" role="alert">
            {error}
          </div>
        )}
        <fieldset disabled={busy}>
          <label>
            Node name
            <input
              value={s.name}
              maxLength={50}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <ActionSettings step={s} columns={columns} update={update} />
          {isFeed(s) && (
            <>
              <p>
                Read up to 30 public entries from GitHub. No sign-in or token. Runs in this tab will
                refresh the data after you connect.
              </p>
              <button
                type="button"
                className="btn w-full"
                disabled={!s.config?.repo}
                onClick={connect}
              >
                {sheet?.live ? 'Refresh GitHub data' : 'Load public data'}
              </button>
              <p>
                {sheet?.live
                  ? sheet.rows.length + ' rows loaded.'
                  : sheet
                    ? 'Using sample data.'
                    : 'Connect to run this workflow.'}
              </p>
            </>
          )}
          {s.kind === 'jsonInput' && (
            <>
              <button className="file-area" onClick={upload}>
                <FileUp size={22} />
                <b className="truncate w-full">{sheet?.filename || 'Choose JSON'}</b>
                {sheet ? 'Replace JSON' : 'Open file'}
              </button>
              <p>
                Upload a JSON array of flat objects, up to 300 KB and 2,000 rows. Fields become
                text. Use non-sensitive data.
              </p>
            </>
          )}
          {s.kind === 'source' && (
            <>
              <div className="group-title">Source file</div>
              <button className="file-area" onClick={upload}>
                <FileUp size={22} />
                <b className="truncate w-full">{sheet?.filename || 'Choose CSV'}</b>
                {sheet ? 'Replace CSV' : 'Open file'}
              </button>
              <p>
                UTF-8 CSV up to 300 KB, 2,000 rows and 40 columns. Running sends data to the API for
                processing. Use non-sensitive data.
              </p>
              {custom && (
                <button className="btn w-full" onClick={reset}>
                  <RotateCcw size={15} />
                  Use sample data
                </button>
              )}
            </>
          )}
          {usesField(s.kind) && (
            <>
              <div className="group-title">
                {s.kind === 'cluster' || s.kind === 'outlier'
                  ? 'Numeric feature'
                  : s.kind === 'split'
                    ? 'Rule'
                    : 'Match key'}
              </div>
              <label>
                Column
                <select
                  aria-label="Column"
                  value={s.field ?? ''}
                  onChange={(e) => update({ field: e.target.value })}
                >
                  <option value="" disabled>
                    Choose column
                  </option>
                  {columns.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          {s.kind === 'outlier' && (
            <>
              <p>
                Compare each number with its three nearest neighbours. An unusually large gap flags
                a row for review. Use at least six numeric rows.
              </p>
              <div className="group-title">Output paths</div>
              <div className="path yes">
                <i />
                <b>Flag</b>Review{trace && <span>{rowCount(trace.routed.yes)}</span>}
              </div>
              <div className="path no">
                <i />
                <b>Rest</b>Typical{trace && <span>{rowCount(trace.routed.no)}</span>}
              </div>
              <p>Check flagged values before changing them. Rare values may be correct.</p>
            </>
          )}
          {s.kind === 'cluster' && (
            <>
              <p>
                Each run learns two groups from this column using one-dimensional k-means. Use
                numbers or rupee amounts with at least two distinct values and no blanks.
              </p>
              <div className="group-title">{trace?.bands ? 'Observed groups' : 'Output paths'}</div>
              <div className="path yes">
                <i />
                <b>High</b>
                {trace?.bands ? 'From ' + trace.bands.highMin : 'Larger values'}
                {trace && <span>{rowCount(trace.routed.yes)}</span>}
              </div>
              <div className="path no">
                <i />
                <b>Low</b>
                {trace?.bands ? 'Up to ' + trace.bands.lowMax : 'Smaller values'}
                {trace && <span>{rowCount(trace.routed.no)}</span>}
              </div>
              {trace?.count === 0 && <p>No rows reached this step.</p>}
              {trace?.bands && (
                <p>These ranges describe this run. Different rows can change the split.</p>
              )}
            </>
          )}
          {s.kind === 'split' && (
            <>
              <label>
                Operator
                <select value={s.op} onChange={(e) => update({ op: e.target.value as Operator })}>
                  {Object.entries(ops).map(([o, [name]]) => (
                    <option key={o} value={o}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {s.op !== 'filled' && (
                <label>
                  Value
                  <input
                    maxLength={128}
                    inputMode={isNumber ? 'decimal' : 'text'}
                    value={s.value || ''}
                    placeholder={isNumber ? 'Enter a number' : 'Enter text'}
                    onChange={(e) => update({ value: e.target.value })}
                  />
                </label>
              )}
              <div className="group-title">Output paths</div>
              {['yes', 'no'].map((p) => (
                <div className={'path ' + p} key={p}>
                  <i />
                  <b>{p === 'yes' ? 'Yes' : 'No'}</b>
                  {p === 'yes' ? 'Matches rule' : 'Otherwise'}
                  {trace && <span>{rowCount(trace.routed[p])}</span>}
                </div>
              ))}
              {isNumber && (
                <p className="hint">
                  <Info size={15} />
                  Use 15000, ₹15,000 or INR 15,000. Blank or invalid amounts go to No.
                </p>
              )}
            </>
          )}
          {s.kind === 'switch' && (
            <>
              <label>
                Case 1 value
                <input
                  value={s.value ?? ''}
                  maxLength={128}
                  onChange={(e) => update({ value: e.target.value })}
                />
              </label>
              <label>
                Case 2 value
                <input
                  value={s.value2 ?? ''}
                  maxLength={128}
                  onChange={(e) => update({ value2: e.target.value })}
                />
              </label>
              <p>
                Exact matches ignore case and surrounding spaces. Everything else goes to Other.
              </p>
              {trace && (
                <p>
                  Case 1: {trace.routed.case1} · Case 2: {trace.routed.case2} · Other:{' '}
                  {trace.routed.other}
                </p>
              )}
            </>
          )}
          {s.kind === 'transform' && (
            <>
              <label>
                Operation
                <select
                  value={s.mode}
                  onChange={(e) => update({ mode: e.target.value as Step['mode'] })}
                >
                  <option value="upper">Uppercase</option>
                  <option value="lower">Lowercase</option>
                  <option value="set">Set text</option>
                </select>
              </label>
              {s.mode === 'set' && (
                <label>
                  Replacement text
                  <input
                    maxLength={128}
                    value={s.value ?? ''}
                    onChange={(e) => update({ value: e.target.value })}
                  />
                </label>
              )}
            </>
          )}
          {s.kind === 'merge' && (
            <p>
              Connect at least two branches to the same input. Merge waits for each one and combines
              their rows in original CSV order.
            </p>
          )}
          {s.kind === 'unique' && (
            <p>
              Keep the first row per key, ignoring case and surrounding spaces. Rows with blank keys
              are kept.
            </p>
          )}
          {s.kind === 'trim' && (
            <p>
              Strip leading and trailing spaces from every cell. Text inside each value stays
              intact.
            </p>
          )}
          {outputs.includes(s.kind) && (
            <>
              <div className="group-title">Export</div>
              <p>
                {result
                  ? rowCount(result.rows.length) + ' ready. Export includes the column headers.'
                  : 'Run the workflow to prepare a ' + formatFor(s.kind) + ' download.'}
              </p>
              <button
                className="btn w-full"
                disabled={!result || !sheet}
                onClick={() =>
                  sheet &&
                  result &&
                  download(result.columns ?? sheet.columns, result.rows, s.name, s.kind)
                }
              >
                <Download size={15} />
                Export {formatFor(s.kind)}
              </button>
            </>
          )}
        </fieldset>
      </div>
      {!inputs.includes(s.kind) && (
        <div className="inspect-footer">
          <button className="subtle" disabled={busy} onClick={remove}>
            <Trash2 />
            Delete node
          </button>
        </div>
      )}
    </aside>
  )
}
