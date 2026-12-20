import { InputError } from './values.mjs'
export function fromRecords(records) {
  if (!Array.isArray(records) || !records.length || records.length > 2000)
    throw new InputError('Choose an array of 1–2,000 JSON objects.')
  const names = new Set()
  for (const record of records) {
    if (!record || typeof record !== 'object' || Array.isArray(record))
      throw new InputError('Each record must be a flat object.')
    for (const [k, v] of Object.entries(record)) {
      if (
        !k.trim() ||
        k.length > 80 ||
        (v !== null && typeof v === 'object') ||
        String(v).length > 4096 ||
        (typeof v === 'number' && !Number.isFinite(v))
      )
        throw new InputError('Use short field names and plain text, numbers, booleans or null.')
      names.add(k)
    }
  }
  if (!names.size || names.size > 40) throw new InputError('Use 1–40 fields across all records.')
  const columns = Array.from(names)
  return {
    columns,
    rows: records.map((r) => columns.map((k) => (Object.hasOwn(r, k) ? String(r[k] ?? '') : ''))),
  }
}
