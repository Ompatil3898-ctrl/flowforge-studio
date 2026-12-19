export const intervals = [0, 15, 60, 1440] as const
export type Schedule = { at: number; repeat: number }
export function plan(at: number, repeat: number, now: number): Schedule {
  if (!Number.isSafeInteger(at) || !Number.isFinite(new Date(at).valueOf()) || at <= now)
    throw Error('Choose a future date and time.')
  if (!intervals.some((value) => value === repeat)) throw Error('Select a repeat interval.')
  return { at, repeat }
}

// Sleeping devices get one catch-up run. Stay on the original cadence and skip the backlog.
export function afterRun(schedule: Schedule, now: number): Schedule | null {
  if (!schedule.repeat) return null
  const step = schedule.repeat * 60000
  const elapsed = Math.max(0, now - schedule.at)
  return { ...schedule, at: schedule.at + (Math.floor(elapsed / step) + 1) * step }
}

export function localTime(at: number) {
  const date = new Date(at)
  return new Date(at - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
