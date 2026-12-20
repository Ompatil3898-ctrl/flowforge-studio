import sales from '../engine/sales.json' with { type: 'json' }
import changes from '../engine/changes.json' with { type: 'json' }
import { inputs, ports } from '../engine/actions.mjs'
import { additions, controls, categories } from './catalog.ts'
import { renderReport } from './exports.ts'
import limits from '../engine/limits.json' with { type: 'json' }
export { limits }
import dispatch from '../engine/dispatch.json' with { type: 'json' }
import outliers from '../engine/outliers.json' with { type: 'json' }
import delivery from '../engine/delivery.json' with { type: 'json' }
import Papa from 'papaparse'
import {
  FileSpreadsheet,
  GitFork,
  ListFilter,
  CopyMinus,
  Scissors,
  Table2,
  ChartScatter,
  ScanSearch,
  Waypoints,
} from 'lucide-react'

export const specs = {
  ...additions,
  source: {
    label: 'CSV input',
    icon: FileSpreadsheet,
    tone: 'mint',
    hint: 'Start with a CSV file',
  },
  split: { label: 'Condition', icon: GitFork, tone: 'violet', hint: 'Split rows by a rule' },
  cluster: { label: 'ML split', icon: ChartScatter, tone: 'cyan', hint: 'Find two numeric groups' },
  outlier: {
    label: 'Find outliers',
    icon: ScanSearch,
    tone: 'peach',
    hint: 'Flag isolated numeric values',
  },
  trim: { label: 'Trim spaces', icon: Scissors, tone: 'cyan', hint: 'Trim every cell' },
  unique: {
    label: 'Deduplicate',
    icon: CopyMinus,
    tone: 'peach',
    hint: 'Keep the first entry per key',
  },
  switch: {
    label: 'Switch',
    icon: GitFork,
    tone: 'violet',
    hint: 'Route two exact values and a fallback',
  },
  merge: {
    label: 'Merge',
    icon: Waypoints,
    tone: 'mint',
    hint: 'Combine branches in input row order',
  },
  transform: {
    label: 'Transform',
    icon: Scissors,
    tone: 'cyan',
    hint: 'Change text in one column',
  },
  output: { label: 'CSV output', icon: Table2, tone: 'blue', hint: 'Collect results for export' },
}
export const ops = {
  gte: ['Greater than or equal to', '≥'],
  lt: ['Less than', '<'],
  eq: ['Equals', '='],
  contains: ['Contains', 'contains'],
  filled: ['Is not empty', 'is set'],
}
export type Kind = keyof typeof specs
export type Operator = keyof typeof ops
export type Step = {
  id: string
  name: string
  kind: Kind
  config?: Record<string, string>
  x: number
  y: number
  field?: string
  op?: Operator
  value?: string
  value2?: string
  mode?: 'upper' | 'lower' | 'set'
  variant?: 'yes' | 'no'
}
export type Link = { from: string; port: string; to: string }
export type Graph = { name: string; steps: Step[]; links: Link[]; example: number; custom: boolean }
export const outputPorts = ports
export function usesField(kind: Kind) {
  return (
    ['split', 'cluster', 'outlier'].includes(kind) ||
    kind === 'unique' ||
    kind === 'switch' ||
    kind === 'transform'
  )
}
export function createsCycle(links: Link[], from: string, to: string) {
  const pending = [to],
    seen = new Set<string>()
  while (pending.length) {
    const id = pending.pop()!
    if (id === from) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const link of links) if (link.from === id) pending.push(link.to)
  }
  return false
}
export type Sheet = { columns: string[]; rows: string[][]; filename: string; live?: boolean }
export type Run = {
  trace: {
    id: string
    count: number
    neighbors?: number
    bands?: { highMin: number; lowMax: number }
    routed: Record<string, number>
  }[]
  results: { id: string; columns?: string[]; rows: string[][] }[]
}
export const palette: Kind[] = Object.values(categories).flat()
export const samples = [
  {
    title: 'Internship tracker',
    field: 'Stipend',
    value: '15000',
    op: 'gte',
    rule: 'Stipend filter',
    yes: 'Shortlist',
    no: 'Review later',
    icon: ListFilter,
    note: 'Sort openings by monthly stipend.',
    sheet: {
      filename: 'internships.csv',
      columns: ['Company', 'Role', 'Stipend', 'Location', 'Mode'],
      rows: [
        ['Northpixel', 'Frontend Intern', '22000', 'Pune', 'Hybrid'],
        ['Cobalt Labs', 'AI Engineer Intern', '12000', 'Bengaluru', 'Remote'],
        ['Cirrus Studio', 'Full Stack Intern', '18000', 'Mumbai', 'On-site'],
        ['Juniper Works', 'DevOps Intern', '15000', 'Pune', 'Remote'],
        ['Deltaform', 'Backend Intern', '10000', 'Kolhapur', 'On-site'],
        ['Maplebyte', 'ML Intern', '24000', 'Hyderabad', 'Hybrid'],
        ['Blue Lantern', 'UI Engineer Intern', '14000', 'Mumbai', 'Remote'],
        ['Paper Kite', 'Automation Intern', '19000', 'Pune', 'Hybrid'],
      ],
    },
  },
  {
    title: 'Stock monitor',
    field: 'Quantity',
    value: '10',
    op: 'lt',
    rule: 'Stock check',
    yes: 'Restock',
    no: 'In stock',
    icon: Table2,
    note: 'Find products below a stock threshold.',
    sheet: {
      filename: 'inventory.csv',
      columns: ['SKU', 'Item', 'Quantity', 'Location'],
      rows: [
        ['CAB-07', 'USB cable', '6', 'A2'],
        ['PWR-03', 'Power adapter', '14', 'A3'],
        ['BAT-06', 'AA battery', '10', 'B4'],
        ['AUD-05', 'Earphones', '0', 'B2'],
        ['NET-03', 'Router', '12', 'C1'],
      ],
    },
  },
  {
    title: 'Support triage',
    field: 'Priority',
    value: 'High',
    op: 'eq',
    rule: 'Priority check',
    yes: 'Urgent',
    no: 'Standard',
    icon: GitFork,
    note: 'Separate high-priority support tickets.',
    sheet: {
      filename: 'tickets.csv',
      columns: ['Ticket', 'Subject', 'Priority', 'Channel'],
      rows: [
        ['T-31', 'Receipt missing', 'Low', 'Email'],
        ['T-32', 'Account blocked', 'High', 'Web'],
        ['T-33', 'Display name', 'Low', 'Chat'],
        ['T-34', 'Order status', 'Medium', 'Web'],
        ['T-35', 'Sync failure', 'High', 'Chat'],
      ],
    },
  },
  {
    title: 'Delivery time clusters',
    field: 'Minutes',
    rule: 'Group by duration',
    yes: 'Longer trips',
    no: 'Shorter trips',
    icon: ChartScatter,
    note: 'Learn two groups from delivery times with ML split.',
    sheet: { filename: 'deliveries.csv', columns: delivery.columns, rows: delivery.rows },
  },
  {
    title: 'Unusual courier fees',
    rule: 'Fee scan',
    field: 'Courier fee',
    yes: 'Review fee',
    no: 'Typical fees',
    icon: ScanSearch,
    note: 'Flag isolated rupee amounts using nearest neighbours.',
    ml: 'outlier',
    sheet: { filename: 'courier-fees.csv', columns: outliers.columns, rows: outliers.rows },
  },
  {
    title: 'Ticket dispatch',
    field: 'Topic',
    icon: Waypoints,
    note: 'Route tickets with Switch, set queues with Transform and Merge the results.',
    sheet: { filename: 'dispatch.csv', columns: dispatch.columns, rows: dispatch.rows },
    workflow: dispatch,
  },
  {
    title: 'City sales report',
    field: 'Status',
    icon: Table2,
    note: 'Filter paid orders, calculate revenue and rank cities.',
    sheet: { filename: 'orders.json', columns: sales.columns, rows: sales.rows },
    workflow: sales,
  },
  {
    title: 'GitHub changelog',
    field: 'Date',
    icon: additions.githubCommits.icon,
    note: 'Demo data · select GitHub commits to load a public repo.',
    sheet: { filename: 'Demo commits', columns: changes.columns, rows: changes.rows },
    workflow: changes,
  },
] satisfies Array<
  {
    ml?: 'outlier'
    title: string
    field: string
    value?: string
    value2?: string
    mode?: 'upper' | 'lower' | 'set'
    op?: Operator
    icon: typeof Table2
    note: string
    sheet: Sheet
  } & (
    | { rule: string; yes: string; no: string }
    | { workflow: typeof dispatch | typeof sales | typeof changes }
  )
>

export function template(index: number): Graph {
  const s = samples[index]
  if (s.workflow) {
    return decodeWorkflow(
      JSON.stringify({
        format: 'flowforge/1',
        graph: {
          name: s.title,
          example: index,
          custom: false,
          steps: s.workflow.nodes,
          links: s.workflow.links,
        },
      }),
    )
  }
  return {
    name: s.title,
    example: index,
    custom: false,
    steps: [
      { id: 'input', name: 'Import CSV', kind: 'source', x: 0, y: 116 },
      {
        id: 'rule',
        name: s.rule,
        ...(s.op
          ? { kind: 'split' as const, op: s.op, value: s.value }
          : { kind: s.ml ?? ('cluster' as const) }),
        x: 295,
        y: 116,
        field: s.field,
      },
      { id: 'pass', name: s.yes, kind: 'output', variant: 'yes', x: 609, y: 0 },
      { id: 'rest', name: s.no, kind: 'output', variant: 'no', x: 609, y: 232 },
    ],
    links: [
      { from: 'input', port: 'out', to: 'rule' },
      { from: 'rule', port: 'yes', to: 'pass' },
      { from: 'rule', port: 'no', to: 'rest' },
    ],
  }
}

export function parseFile(text: string, filename: string): Sheet {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t'],
  })
  if (parsed.errors.some((e) => e.code !== 'UndetectableDelimiter'))
    throw Error('Malformed CSV. Check quotes and separators.')
  const [header, ...rows] = parsed.data
  const columns = header?.map((c) => c.trim())
  if (
    !columns?.length ||
    columns.length > 40 ||
    columns.some((c) => !c || c.length > 80) ||
    new Set(columns).size !== columns.length
  )
    throw Error('Use 1–40 unique column names, up to 80 characters each.')
  if (
    !rows.length ||
    rows.length > 2000 ||
    rows.some((r) => r.length !== columns.length || r.some((c) => c.length > 4096))
  )
    throw Error('Check the column count and use 1–2,000 rows with cells up to 4,096 characters.')
  return { columns, rows, filename }
}

export function download(columns: string[], rows: string[][], name: string, kind = 'output') {
  if (kind === 'jsonOutput' || kind === 'markdown') {
    const json = kind === 'jsonOutput'
    const file = new Blob([renderReport(kind, columns, rows)], {
      type: json ? 'application/json' : 'text/markdown;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = (name.replace(/[^a-z0-9_-]+/gi, '-') || 'report') + (json ? '.json' : '.md')
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    return
  }
  const csv = Papa.unparse([columns, ...rows], {
    escapeFormulae: /^\s*[=+@\-\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/,
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  a.download = (name.replace(/[^a-z0-9_-]+/gi, '-') || 'output') + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// Project files contain only the editable graph. Unfinished branches are allowed
// so a draft can travel between devices before its first successful run.
function cleanGraph(g: Graph): Graph {
  function check(ok: unknown): asserts ok {
    if (!ok) throw Error('Invalid workflow. Check the nodes, connections and file version.')
  }
  const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max
  check(
    g &&
      text(g.name, 54) &&
      Number.isInteger(g.example) &&
      samples[g.example] &&
      typeof g.custom === 'boolean',
  )
  check(
    Array.isArray(g.steps) &&
      g.steps.length > 0 &&
      g.steps.length <= limits.nodes &&
      Array.isArray(g.links) &&
      g.links.length <= limits.links,
  )
  const kinds = new Map<string, Kind>()
  const steps = g.steps.map((s) => {
    check(
      s && text(s.id, 48) && /^[A-Za-z][\w-]*$/.test(s.id) && s.id !== 'trace' && !kinds.has(s.id),
    )
    check(
      typeof s.kind === 'string' &&
        Object.hasOwn(specs, s.kind) &&
        (s.id === 'input') === inputs.includes(s.kind),
    )
    check(
      text(s.name, 50) && [s.x, s.y].every((n) => Number.isFinite(n) && Math.abs(n) <= 1_000_000),
    )
    const step: Step = { id: s.id, name: s.name, kind: s.kind, x: s.x, y: s.y }
    if (controls(s.kind).length) {
      check(s.config && typeof s.config === 'object' && !Array.isArray(s.config))
      step.config = Object.fromEntries(
        controls(s.kind).map((k) => {
          const value = s.config![k]
          check(text(value, 200))
          return [k, value]
        }),
      )
    }
    if (usesField(s.kind)) {
      check(text(s.field, 80))
      step.field = s.field
    }
    if (s.kind === 'split') {
      check(typeof s.op === 'string' && Object.hasOwn(ops, s.op) && text(s.value, 128))
      step.op = s.op
      step.value = s.value
    }
    if (s.kind === 'switch' || s.kind === 'transform') {
      check(text(s.value, 128))
      step.value = s.value
    }
    if (s.kind === 'switch') {
      check(text(s.value2, 128))
      step.value2 = s.value2
    }
    if (s.kind === 'transform') {
      check(s.mode && ['upper', 'lower', 'set'].includes(s.mode))
      step.mode = s.mode
    }
    if (s.variant === 'yes' || s.variant === 'no') step.variant = s.variant
    kinds.set(s.id, s.kind)
    return step
  })
  check(kinds.has('input'))
  const accepted: Link[] = []
  const incoming = new Set<string>()
  const used = new Set<string>()
  const links = g.links.map((link) => {
    check(link && kinds.has(link.from) && kinds.has(link.to))
    const { from, to, port } = link
    const kind = kinds.get(from)
    check(kind && to !== 'input' && (!incoming.has(to) || kinds.get(to) === 'merge'))
    check(kind && outputPorts(kind).includes(port))
    const key = from + ':' + port
    check(!used.has(key))
    used.add(key)
    check(!createsCycle(accepted, from, to))
    incoming.add(to)
    accepted.push({ from, to, port })
    return { from, to, port }
  })
  return { name: g.name, example: g.example, custom: g.custom, steps, links }
}

export function encodeWorkflow(graph: Graph) {
  return JSON.stringify({ format: 'flowforge/1', graph: cleanGraph(graph) }, null, 2)
}

export function downloadWorkflow(graph: Graph) {
  const blob = new Blob([encodeWorkflow(graph)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = (graph.name.replace(/[^a-z0-9_-]+/gi, '-') || 'workflow') + '.flowforge.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function decodeWorkflow(raw: string): Graph {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    throw Error('Choose a valid FlowForge JSON file.')
  }
  if (file?.format !== 'flowforge/1') throw Error('Unsupported workflow file version.')
  return cleanGraph(file.graph)
}

// Retain source positions so a result can be located after clearing the search.
export function searchRows(rows: string[][], query: string) {
  const term = query.trim().toLowerCase()
  return rows.flatMap((cells, index) =>
    !term || cells.some((cell) => cell.toLowerCase().includes(term))
      ? [{ cells, number: index + 1 }]
      : [],
  )
}
