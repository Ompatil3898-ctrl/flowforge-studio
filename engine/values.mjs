// Validate grouping before stripping separators. A malformed 1,50 must not become 150.
const amount = /^([+-]?)\s*(?:₹|INR)?\s*(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(\.\d+)?$/i
export function parseAmount(value) {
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

export function matches(cell, op, value) {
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
