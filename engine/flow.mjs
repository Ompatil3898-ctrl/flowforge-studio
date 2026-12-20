import fields from './fields.json' with { type: 'json' }
import { inputs, outputs, ports, processStep } from './actions.mjs'
import { InputError, matches, parseAmount } from './values.mjs'
export { InputError }
import limits from './limits.json' with { type: 'json' }
import { flagOutliers } from './outliers.mjs'
import { fitTwoGroups } from './cluster.mjs'

// The server receives row arrays, not executable rules. A row follows a single
// path, so even a complex split never multiplies the number of output rows.
const operators = new Set(['gte', 'lt', 'eq', 'contains', 'filled'])
const kinds = new Set([
  ...Object.keys(fields),
  'source',
  'split',
  'cluster',
  'outlier',
  'trim',
  'unique',
  'output',
  'switch',
  'merge',
  'transform',
])
const text = (s, length) => typeof s === 'string' && s.length <= length
const validId = (id) => text(id, 48) && /^[a-zA-Z][\w-]*$/.test(id)
export function execute(payload) {
  const { columns: initial, rows, nodes, links } = payload ?? {}
  if (
    !Array.isArray(initial) ||
    !initial.length ||
    initial.length > 40 ||
    initial.some((c) => !text(c, 80) || !c.trim()) ||
    new Set(initial).size !== initial.length
  )
    throw new InputError('Use 1–40 distinct, named columns.')
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 2000 ||
    rows.some(
      (r) => !Array.isArray(r) || r.length !== initial.length || r.some((c) => !text(c, 4096)),
    )
  )
    throw new InputError(
      'Use 1–2,000 rows with the same column count and cells up to 4,096 characters.',
    )
  if (
    !Array.isArray(nodes) ||
    !nodes.length ||
    nodes.length > limits.nodes ||
    !Array.isArray(links) ||
    links.length > limits.links
  )
    throw new InputError(`Use up to ${limits.nodes} steps and ${limits.links} connections.`)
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
    if (n.kind === 'split') {
      if (!operators.has(n.op) || !text(n.value, 128) || (n.op !== 'filled' && !n.value.trim()))
        throw new InputError('Set a comparison and value.', n.id)
      if (['gte', 'lt'].includes(n.op) && !Number.isFinite(parseAmount(n.value)))
        throw new InputError('Enter a number such as 15000 or ₹15,000.', n.id)
    }
    if (
      n.kind === 'switch' &&
      (!text(n.value, 128) ||
        !text(n.value2, 128) ||
        !n.value.trim() ||
        !n.value2.trim() ||
        matches(n.value, 'eq', n.value2))
    )
      throw new InputError('Enter two different switch values.', n.id)
    if (n.kind === 'transform' && !['upper', 'lower', 'set'].includes(n.mode))
      throw new InputError('Choose a transform operation.', n.id)
    if (n.kind === 'transform' && n.mode === 'set' && !text(n.value, 128))
      throw new InputError('Enter replacement text up to 128 characters.', n.id)
    byId.set(n.id, n)
  }
  const sources = nodes.filter((n) => inputs.includes(n.kind))
  if (sources.length !== 1) throw new InputError('Use exactly one input source.')
  const next = new Map(),
    incoming = new Map()
  for (const l of links) {
    if (
      !l ||
      !byId.has(l.from) ||
      !byId.has(l.to) ||
      !ports(byId.get(l.from).kind).includes(l.port) ||
      l.from === l.to ||
      inputs.includes(byId.get(l.to).kind)
    )
      throw new InputError('Check the workflow connections.')
    const slot = l.from + ':' + l.port
    const parents = incoming.get(l.to) ?? []
    if (next.has(slot) || (parents.length && byId.get(l.to).kind !== 'merge'))
      throw new InputError('Each output accepts one wire; use Merge to combine branches.', l.to)
    parents.push(slot)
    incoming.set(l.to, parents)
    next.set(slot, l.to)
  }
  const seen = new Set(),
    stack = new Set()
  function validate(n) {
    if (stack.has(n.id)) throw new InputError('Remove the loop.', n.id)
    if (seen.has(n.id)) return
    seen.add(n.id)
    stack.add(n.id)
    if (n.kind === 'merge' && (incoming.get(n.id)?.length ?? 0) < 2)
      throw new InputError('Connect at least two branches to Merge.', n.id)
    for (const port of ports(n.kind)) {
      const target = next.get(n.id + ':' + port)
      if (!target)
        throw new InputError('Connect the ' + port.toUpperCase() + ' port to another step.', n.id)
      validate(byId.get(target))
    }
    stack.delete(n.id)
  }
  validate(sources[0])
  if (seen.size !== nodes.length)
    throw new InputError(
      'Connect this step to the source or remove it.',
      nodes.find((n) => !seen.has(n.id)).id,
    )
  const indexByRow = new WeakMap(rows.map((row, i) => [row, i]))
  const received = new Map()
  const trace = [],
    results = [],
    visited = new Set()
  function visit(n, batch, slot, columns) {
    if (n.kind === 'merge') {
      const held = received.get(n.id) ?? new Map()
      for (const branch of held.values()) {
        if (
          branch.columns.length !== columns.length ||
          branch.columns.some((x, i) => x !== columns[i])
        )
          throw new InputError('Merge needs identical columns in the same order.', n.id)
      }
      held.set(slot, { batch, columns })
      received.set(n.id, held)
      if (held.size !== incoming.get(n.id).length) return
      batch = incoming
        .get(n.id)
        .flatMap((key) => held.get(key).batch)
        .sort((a, b) => indexByRow.get(a) - indexByRow.get(b))
      received.delete(n.id)
    }
    if (visited.has(n.id)) throw new InputError('Remove the loop.', n.id)
    visited.add(n.id)
    if (
      ['split', 'cluster', 'outlier', 'unique', 'switch', 'transform'].includes(n.kind) &&
      !columns.includes(n.field)
    )
      throw new InputError('Select a column from this input.', n.id)
    const index = columns.indexOf(n.field)
    let groups = { out: batch, yes: [], no: [] }
    let bands
    if (Object.hasOwn(fields, n.kind) && !inputs.includes(n.kind) && !outputs.includes(n.kind)) {
      const action = processStep(n, columns, batch, indexByRow)
      columns = action.columns
      groups = action.groups
    } else if (n.kind === 'cluster' || n.kind === 'outlier') {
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
        if (n.kind === 'outlier') {
          const flags = flagOutliers(values)
          if (!flags)
            throw new InputError(
              'Outlier detection needs 6 or more numeric rows with finite distances.',
              n.id,
            )
          batch.forEach((row, i) => groups[flags[i] ? 'yes' : 'no'].push(row))
        } else {
          bands = fitTwoGroups(values)
          if (!bands) throw new InputError('Clustering needs at least two distinct numbers.', n.id)
          const { highMin } = bands
          batch.forEach((row, i) => groups[values[i] >= highMin ? 'yes' : 'no'].push(row))
        }
      }
    } else if (n.kind === 'split') {
      for (const row of batch) groups[matches(row[index], n.op, n.value) ? 'yes' : 'no'].push(row)
    } else if (n.kind === 'switch') {
      Object.assign(groups, { case1: [], case2: [], other: [] })
      for (const row of batch) {
        const port = matches(row[index], 'eq', n.value)
          ? 'case1'
          : matches(row[index], 'eq', n.value2)
            ? 'case2'
            : 'other'
        groups[port].push(row)
      }
    } else if (n.kind === 'trim' || n.kind === 'transform') {
      groups.out = batch.map((row) => {
        const updated = n.kind === 'trim' ? row.map((c) => c.trim()) : [...row]
        if (n.kind === 'transform') {
          const cell = row[index]
          updated[index] =
            n.mode === 'upper'
              ? cell.toUpperCase()
              : n.mode === 'lower'
                ? cell.toLowerCase()
                : n.value
          if (updated[index].length > 4096)
            throw new InputError('Transformed value exceeds 4,096 characters.', n.id)
        }
        indexByRow.set(updated, indexByRow.get(row))
        return updated
      })
    } else if (n.kind === 'unique') {
      const seen = new Set()
      groups.out = batch.filter((row) => {
        const key = row[index].trim().toLowerCase()
        if (!key) return true
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    } else if (outputs.includes(n.kind)) {
      const changed = initial.length !== columns.length || columns.some((c, i) => c !== initial[i])
      results.push({ id: n.id, rows: batch, ...(changed ? { columns } : {}) })
    }
    trace.push({
      id: n.id,
      count: batch.length,
      ...(bands ? { bands } : {}),
      ...(n.kind === 'outlier' ? { neighbors: 3 } : {}),
      routed: Object.fromEntries(ports(n.kind).map((p) => [p, groups[p].length])),
    })
    for (const port of ports(n.kind)) {
      const target = next.get(n.id + ':' + port)
      if (!target)
        throw new InputError('Connect the ' + port.toUpperCase() + ' port to another step.', n.id)
      visit(byId.get(target), groups[port], n.id + ':' + port, columns)
    }
  }
  visit(sources[0], rows, null, initial)
  if (visited.size !== nodes.length)
    throw new InputError(
      'Connect this step to the source or remove it.',
      nodes.find((n) => !visited.has(n.id)).id,
    )
  return { trace, results }
}
