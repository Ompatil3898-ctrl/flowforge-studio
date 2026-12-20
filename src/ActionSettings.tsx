import { choices } from '../engine/actions.mjs'
import { controls, isColumn, labels } from './catalog'
import type { Step } from './model'

export default function ActionSettings({
  step,
  columns,
  update,
}: {
  step: Step
  columns: string[]
  update: (patch: Partial<Step>) => void
}) {
  const config = step.config ?? {}
  return (
    <>
      {controls(step.kind).map((key) => {
        if (
          (key === 'measure' && config.metric === 'count') ||
          (key === 'query' && config.match === 'is filled')
        )
          return null
        const options = isColumn(key) ? columns : choices[key]
        const label = key === 'column' && step.kind === 'summarize' ? 'Group by' : labels[key]
        const set = (value: string) => update({ config: { ...config, [key]: value } })
        return (
          <label key={key}>
            {label}
            {options ? (
              <select value={config[key] ?? ''} onChange={(e) => set(e.target.value)}>
                <option value="" disabled>
                  Choose {label.toLowerCase()}
                </option>
                {config[key] && !options.includes(config[key]) && (
                  <option disabled value={config[key]}>
                    Missing · {config[key]}
                  </option>
                )}
                {options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={config[key] ?? ''}
                maxLength={key === 'name' ? 80 : 200}
                placeholder={
                  key === 'repo' ? 'owner/repository' : key === 'pattern' ? 'Hello {{Name}}' : ''
                }
                inputMode={key === 'count' ? 'numeric' : 'text'}
                onChange={(e) => set(e.target.value)}
              />
            )}
          </label>
        )
      })}
      {step.kind === 'compose' && (
        <>
          <p>Insert fields at the end of your message.</p>
          <div className="tokens">
            {columns.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() =>
                  update({
                    config: {
                      ...config,
                      pattern: (config.pattern + '{{' + c + '}}').slice(0, 200),
                    },
                  })
                }
              >
                {c}
              </button>
            ))}
          </div>
        </>
      )}
      {step.kind === 'validate' && (
        <p>
          Yes sends matching values onward. No catches invalid values. Dates use YYYY-MM-DD or ISO
          timestamps.
        </p>
      )}
      {step.kind === 'duplicates' && (
        <p>
          Yes collects repeats. No keeps the first match and blank keys. Spaces and case are
          ignored.
        </p>
      )}
      {step.kind === 'mask' && <p>Only output values are masked. Use non-sensitive inputs.</p>}
      {step.kind === 'date' && (
        <p>Use YYYY-MM-DD or ISO timestamps. Keeps the written date without timezone conversion.</p>
      )}
    </>
  )
}
