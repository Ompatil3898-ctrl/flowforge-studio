import fields from './fields.json' with { type: 'json' }
import { InputError, matches, parseAmount } from './values.mjs'

export const inputs = ['source', 'jsonInput', 'githubCommits', 'githubIssues', 'githubReleases']
export const outputs = ['output', 'jsonOutput', 'markdown']
export const forks = ['split', 'cluster', 'outlier', 'validate', 'duplicates']
export function ports(kind) {
  return kind === 'switch'
    ? ['case1', 'case2', 'other']
    : forks.includes(kind)
      ? ['yes', 'no']
      : outputs.includes(kind)
        ? []
        : ['out']
}
export const choices = {
  match: ['equals', 'contains', 'is filled', 'at least', 'less than'],
  check: ['email', 'number', 'date', 'required'],
  order: ['A to Z', 'Z to A', 'smallest first', 'largest first'],
  take: ['first', 'last'],
  visibility: ['hide all', 'last four', 'email domain'],
  period: ['day', 'month', 'year'],
  operation: ['multiply', 'divide', 'add', 'subtract'],
  metric: ['count', 'sum', 'average', 'minimum', 'maximum'],
}
export function outputColumns(columns, step) {
  const { kind, config: c = {} } = step
  const name = c.name?.trim()
  if (kind === 'drop') return columns.filter((col) => col !== c.column)
  if (kind === 'rename' && name) return columns.map((col) => (col === c.column ? name : col))
  if (kind === 'summarize') return [c.column, name].filter(Boolean)
  if ((kind === 'calculate' || kind === 'compose') && name) return [...columns, name]
  return columns
}

const key = (value) => value.trim().toLowerCase()
const validDay = (value) => {
  const day = value.trim().split('T')[0]
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false
  const d = new Date(day + 'T00:00:00Z')
  return (
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === day &&
    (day === value.trim() ||
      (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value.trim()) &&
        Number.isFinite(Date.parse(value.trim()))))
  )
}
function valid(value, check) {
  if (check === 'number') return Number.isFinite(parseAmount(value))
  if (check === 'date') return validDay(value)
  if (check === 'email') return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value.trim())
  return Boolean(value.trim())
}

// No expressions or regular expressions from the workflow are evaluated.
export function processStep(step, columns, rows, positions) {
  const { kind, config: c } = step
  function fail(message) {
    throw new InputError(message, step.id)
  }
  if (!c || typeof c !== 'object' || Array.isArray(c)) fail('Configure this step first.')
  for (const k of fields[kind]) {
    const v = c[k]
    if ((k === 'measure' && c.metric === 'count') || (k === 'query' && c.match === 'is filled'))
      continue
    if (typeof v !== 'string' || v.length > 200 || (!v.trim() && k !== 'replacement'))
      fail('Set ' + k + ' for this step.')
    if (choices[k] && !choices[k].includes(v)) fail('Choose a valid ' + k + '.')
    if (['column', 'measure', 'second'].includes(k) && !columns.includes(v))
      fail('Choose an available column for ' + k + '.')
  }
  const next = outputColumns(columns, step)
  if (
    !next.length ||
    next.length > 40 ||
    next.some((x) => !x || x.length > 80) ||
    new Set(next).size !== next.length
  )
    fail('Use 1–40 distinct column names, up to 80 characters each.')
  const i = columns.indexOf(c.column)
  const number = (row, j) => {
    const value = parseAmount(row[j])
    if (!Number.isFinite(value))
      fail('Expected a number in ' + columns[j] + ' at row ' + (positions.get(row) + 1) + '.')
    return value
  }
  const decimal = (n) => {
    if (!Number.isFinite(n)) fail('The calculated value is too large.')
    return String(Number(n.toPrecision(14)))
  }
  const carry = (before, after) => {
    positions.set(after, positions.get(before))
    return after
  }
  const output = (out) => ({ groups: { out }, columns: next })
  if (kind === 'limit') {
    if (!/^[1-9]\d{0,3}$/.test(c.count) || Number(c.count) > 2000) fail('Choose 1–2,000 rows.')
    const n = Number(c.count)
    return output(c.take === 'first' ? rows.slice(0, n) : rows.slice(-n))
  }
  if (kind === 'filter') {
    const op = {
      equals: 'eq',
      contains: 'contains',
      'is filled': 'filled',
      'at least': 'gte',
      'less than': 'lt',
    }[c.match]
    if (['gte', 'lt'].includes(op) && !Number.isFinite(parseAmount(c.query)))
      fail('Use a numeric comparison value.')
    return output(rows.filter((row) => matches(row[i], op, c.query || '')))
  }
  if (kind === 'validate' || kind === 'duplicates') {
    const seen = new Set(),
      groups = { yes: [], no: [] }
    for (const row of rows) {
      const v = key(row[i])
      const pass = kind === 'validate' ? valid(row[i], c.check) : v && seen.has(v)
      groups[pass ? 'yes' : 'no'].push(row)
      seen.add(v)
    }
    return { groups, columns: next }
  }
  if (kind === 'sort') {
    const sign = ['Z to A', 'largest first'].includes(c.order) ? -1 : 1
    const numeric = c.order.endsWith('first')
    const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
    return output(
      rows
        .map((row) => ({ row, v: numeric ? number(row, i) : row[i] }))
        .sort((a, b) => sign * (numeric ? a.v - b.v : collator.compare(a.v, b.v)))
        .map((x) => x.row),
    )
  }
  if (kind === 'summarize') {
    const groups = new Map(),
      j = columns.indexOf(c.measure)
    for (const row of rows) {
      const k = row[i].trim()
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(row)
    }
    return output(
      Array.from(groups, ([label, batch]) => {
        if (c.metric === 'count') return carry(batch[0], [label, String(batch.length)])
        const numbers = batch.map((r) => number(r, j))
        const sum = numbers.reduce((a, b) => a + b, 0)
        const total =
          c.metric === 'minimum'
            ? Math.min(...numbers)
            : c.metric === 'maximum'
              ? Math.max(...numbers)
              : c.metric === 'average'
                ? sum / batch.length
                : sum
        return carry(batch[0], [label, decimal(total)])
      }),
    )
  }
  if (kind === 'rename') return output(rows)
  if (kind === 'drop')
    return output(
      rows.map((r) =>
        carry(
          r,
          r.filter((_, j) => j !== i),
        ),
      ),
    )
  const tokens = []
  if (kind === 'compose') {
    for (const m of c.pattern.matchAll(/\{\{([^{}]+)\}\}/g)) {
      const at = columns.indexOf(m[1].trim())
      if (at < 0) fail('Unknown column ' + m[1] + '.')
      tokens.push([m.index, m[0].length, at])
    }
    if (!tokens.length) fail('Use {{Column}} to insert a value.')
  }
  let growth = 0
  return output(
    rows.map((row) => {
      const cell = row[i],
        updated = [...row]
      let v
      switch (kind) {
        case 'fill':
          v = cell.trim() ? cell : c.fallback
          break
        case 'replace': {
          const parts = cell.split(c.find)
          if (cell.length + (parts.length - 1) * (c.replacement.length - c.find.length) > 4096)
            fail('Replacement exceeds 4,096 characters.')
          v = parts.join(c.replacement)
          break
        }
        case 'mask':
          v = !cell
            ? ''
            : c.visibility === 'last four' && cell.length > 4
              ? '••••' + cell.slice(-4)
              : c.visibility === 'email domain' && valid(cell, 'email')
                ? '•••@' + cell.trim().split('@')[1]
                : '••••'
          break
        case 'date':
          if (!validDay(cell)) fail('Expected YYYY-MM-DD or an ISO timestamp in ' + c.column + '.')
          v = cell.trim().slice(0, { day: 10, month: 7, year: 4 }[c.period])
          break
        case 'compose': {
          let start = 0
          v = ''
          for (const [offset, size, at] of tokens) {
            v += c.pattern.slice(start, offset) + row[at]
            if (v.length > 4096) fail('Composed text exceeds 4,096 characters.')
            start = offset + size
          }
          v += c.pattern.slice(start)
          break
        }
        case 'calculate': {
          const a = number(row, i),
            b = number(row, columns.indexOf(c.second))
          if (c.operation === 'divide' && b === 0) fail('Cannot divide by zero.')
          v = decimal(
            c.operation === 'multiply'
              ? a * b
              : c.operation === 'divide'
                ? a / b
                : c.operation === 'add'
                  ? a + b
                  : a - b,
          )
          break
        }
        default:
          fail('Unsupported action.')
      }
      if (v.length > 4096) fail('A result exceeds 4,096 characters.')
      const append = kind === 'calculate' || kind === 'compose'
      growth += Math.max(0, v.length - (append ? 0 : cell.length))
      if (growth > 300000) fail('Too much generated text. Reduce the input or limit the rows.')
      updated[append ? row.length : i] = v
      return carry(row, updated)
    }),
  )
}
