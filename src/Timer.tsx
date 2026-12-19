import { useEffect, useRef, useState } from 'react'
import { AlarmClock, X } from 'lucide-react'
import { plan, localTime, type Schedule } from './schedule'

type Props = {
  name: string
  rows: number
  active: Schedule | null
  save: (next: Schedule | null) => void
  close: () => void
}
export function describeTime(at: number) {
  return new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

export default function Timer({ name, rows, active, save, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [choice, choose] = useState('60')
  const [repeat, setRepeat] = useState(active?.repeat ?? 0)
  const [custom, setCustom] = useState(() => localTime(Date.now() + 3600000))
  const [error, setError] = useState('')
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="dialog dashboard timer"
      aria-label="Schedule workflow"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <form
        className="dashboard-body"
        onSubmit={(e) => {
          e.preventDefault()
          try {
            const now = Date.now()
            const at =
              choice === 'custom' ? new Date(custom).getTime() : now + Number(choice) * 1000
            if (choice === 'custom' && Number.isFinite(at) && localTime(at) !== custom)
              throw Error('Choose a valid local time.')
            save(plan(at, repeat, now))
          } catch (problem) {
            setError((problem as Error).message)
          }
        }}
      >
        <div className="dialog-head">
          <h2>Schedule workflow</h2>
          <button type="button" className="ico" title="Close schedule" onClick={close}>
            <X />
          </button>
        </div>
        <p className="truncate">
          {name} · {rows.toLocaleString()} input {rows === 1 ? 'row' : 'rows'}
        </p>
        {active && (
          <div className="draft-card">
            <div>
              <small>Next run</small>
              <strong>{describeTime(active.at)}</strong>
            </div>
            <button type="button" className="btn danger" onClick={() => save(null)}>
              Cancel schedule
            </button>
          </div>
        )}
        <label>
          First run
          <select
            value={choice}
            onChange={(e) => {
              choose(e.target.value)
              setError('')
            }}
          >
            <option value="10">In 10 seconds</option>
            <option value="60">In 1 minute</option>
            <option value="600">In 10 minutes</option>
            <option value="custom">Choose date and time</option>
          </select>
        </label>
        {choice === 'custom' && (
          <label>
            Local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}
            <input
              type="datetime-local"
              value={custom}
              required
              onChange={(e) => {
                setCustom(e.target.value)
                setError('')
              }}
            />
          </label>
        )}
        <label>
          Repeat
          <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))}>
            <option value={0}>Once</option>
            <option value={15}>Every 15 minutes</option>
            <option value={60}>Hourly</option>
            <option value={1440}>Every 24 hours</option>
          </select>
        </label>
        <p>
          Keep this tab open. Each run uses the current rows in memory. Editing the workflow,
          changing the CSV, reloading or closing cancels the timer. A sleeping tab can run late.
        </p>
        {!rows && <p role="alert">Choose a CSV file before scheduling.</p>}
        {error && (
          <div className="dash-alert" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="btn primary w-full" disabled={!rows}>
          <AlarmClock size={16} />
          {active ? 'Replace schedule' : 'Start schedule'}
        </button>
      </form>
    </dialog>
  )
}
