import { flagOutliers } from './outliers.mjs'
import { fitTwoGroups } from './cluster.mjs'

// The server receives row arrays, not executable rules. A row follows a single
// path, so even a complex split never multiplies the number of output rows.
const operators = new Set(['gte', 'lt', 'eq', 'contains', 'filled'])
const kinds = new Set(['source', 'split', 'cluster', 'outlier', 'trim', 'unique', 'output'])
const text = (s, length) => typeof s === 'string' && s.length <= length
const validId = (id) => text(id, 48) && /^[a-zA-Z][\w-]*$/.test(id)
const ports = (kind) =>
  kind === 'split' || kind === 'cluster' || kind === 'outlier' ? ['yes', 'no'] : kind === 'output' ? [] : ['out']
// Validate grouping before stripping separators. A malformed 1,50 must not become 150.
const amount = /^([+-]?)\s*(?:₹|INR)?\s*(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(\.\d+)?$/i
function parseAmount(value) {
  const raw = value.trim()
  if (!raw) return NaN
  if (!/[,₹]|inr/i.test(raw)) return Number(raw)
  const match = amount.exec(raw)
  if (!match) return NaN
  const [, sign, digits, fraction = ''] = match
  return Number(sign + digits.replaceAll(',', '') + fraction)
}

export class InputError extends Error {
  constructor(message, nodeId) {
    super(message)
    this.nodeId = nodeId
  }
}

function matches(cell, op, value) {
  const actual = cell.trim().toLowerCase()
  const expected = value.trim().toLowerCase()
  if (op === 'filled') return actual !== ''
  if (op === 'eq') return actual === expected
  if (op === 'contains') return actual.includes(expected)
  const number = parseAmount(actual)
  if (!Number.isFinite(number)) return false
  const threshold = parseAmount(expected)
  return op === 'gte' ? number >= threshold : number < threshold
}

export function execute(payload) {
  const { columns, rows, nodes, links } = payload ?? {}
  if (
    !Array.isArray(columns) ||
    !columns.length ||
    columns.length > 40 ||
    columns.some((c) => !text(c, 80) || !c.trim()) ||
    new Set(columns).size !== columns.length
  )
    throw new InputError('Use 1–40 distinct, named columns.')
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 2000 ||
    rows.some(
      (r) => !Array.isArray(r) || r.length !== columns.length || r.some((c) => !text(c, 4096)),
    )
  )
    throw new InputError(
      'Use 1–2,000 rows with the same column count and cells up to 4,096 characters.',
    )
  if (
    !Array.isArray(nodes) ||
    !nodes.length ||
    nodes.length > 24 ||
    !Array.isArray(links) ||
    links.length > 24
  )
    throw new InputError('Use up to 24 steps.')
  const byId = new Map()
  for (const n of nodes) {
    if (
      !validId(n?.id) ||
      byId.has(n.id) ||
      !kinds.has(n.kind) ||
      !text(n.name, 50) ||
      !n.name.trim()
    )
      throw new InputError('Check step IDs, names and types.')
    if (['split', 'cluster', 'outlier', 'unique'].includes(n.kind) && !columns.includes(n.field))
      throw new InputError('Select a column from this input.', n.id)
    if (n.kind === 'split') {
      if (!operators.has(n.op) || !text(n.value, 128) || (n.op !== 'filled' && !n.value.trim()))
        throw new InputError('Set a comparison and value.', n.id)
      if (['gte', 'lt'].includes(n.op) && !Number.isFinite(parseAmount(n.value)))
        throw new InputError('Enter a number such as 15000 or ₹15,000.', n.id)
    }
    byId.set(n.id, n)
  }
  const sources = nodes.filter((n) => n.kind === 'source')
  if (sources.length !== 1) throw new InputError('Use exactly one CSV source.')
  const next = new Map(),
    incoming = new Set()
  for (const l of links) {
    if (
      !l ||
      !byId.has(l.from) ||
      !byId.has(l.to) ||
      !ports(byId.get(l.from).kind).includes(l.port) ||
      l.from === l.to ||
      byId.get(l.to).kind === 'source'
    )
      throw new InputError('Check the workflow connections.')
    const slot = l.from + ':' + l.port
    if (next.has(slot) || incoming.has(l.to))
      throw new InputError('Each port accepts one connection.', l.to)
    incoming.add(l.to)
    next.set(slot, l.to)
  }
  const trace = [],
    results = [],
    visited = new Set()
  function visit(n, batch) {
    if (visited.has(n.id)) throw new InputError('Remove the loop.', n.id)
    visited.add(n.id)
    const index = columns.indexOf(n.field)
    const groups = { out: batch, yes: [], no: [] }
    let bands
    if (n.kind === 'cluster' || n.kind === 'outlier') {
      if (batch.length) {
        const values = batch.map((row) => parseAmount(row[index]))
        const invalid = values.filter((value) => !Number.isFinite(value)).length
        if (invalid)
          throw new InputError(
            'Found ' +
              invalid +
              ' blank or non-numeric cells in ' +
              n.field +
              '. Choose a numeric column or clean the input.',
            n.id,
          )
        if(n.kind==='outlier'){
          const flags = flagOutliers(values)
          if(!flags) throw new InputError('Outlier detection needs 6 or more numeric rows with finite distances.',n.id)
          batch.forEach((row,i)=>groups[flags[i]?'yes':'no'].push(row))
        } else {
        bands = fitTwoGroups(values)
        if (!bands) throw new InputError('Clustering needs at least two distinct numbers.', n.id)
        const { highMin } = bands
        batch.forEach((row, i) => groups[values[i] >= highMin ? 'yes' : 'no'].push(row))
        }
      }
    } else if (n.kind === 'split') {
      for (const row of batch) groups[matches(row[index], n.op, n.value) ? 'yes' : 'no'].push(row)
    } else if (n.kind === 'trim') {
      groups.out = batch.map((row) => row.map((c) => c.trim()))
    } else if (n.kind === 'unique') {
      const seen = new Set()
      groups.out = batch.filter((row) => {
        const key = row[index].trim().toLowerCase()
        if (!key) return true
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    } else if (n.kind === 'output') results.push({ id: n.id, rows: batch })
    trace.push({
      id: n.id,
      count: batch.length,
      ...(bands ? { bands } : {}),
      ...(n.kind==='outlier' ? {neighbors:3} : {}),
      routed: Object.fromEntries(ports(n.kind).map((p) => [p, groups[p].length])),
    })
    for (const port of ports(n.kind)) {
      const target = next.get(n.id + ':' + port)
      if (!target)
        throw new InputError('Connect the ' + port.toUpperCase() + ' port to another step.', n.id)
      visit(byId.get(target), groups[port])
    }
  }
  visit(sources[0], rows)
  if (visited.size !== nodes.length)
    throw new InputError(
      'Connect this step to the source or remove it.',
      nodes.find((n) => !visited.has(n.id)).id,
    )
  return { trace, results }
}
