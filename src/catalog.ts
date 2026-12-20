import {
  GitCommitHorizontal,
  CircleDot,
  Tag,
  FileJson,
  Funnel,
  BadgeCheck,
  CopyCheck,
  ArrowDownAZ,
  ListEnd,
  PaintBucket,
  Replace,
  EyeOff,
  CalendarDays,
  Calculator,
  TextCursorInput,
  Sigma,
  PenLine,
  Columns2,
  Braces,
  FileText,
  type LucideIcon,
} from 'lucide-react'
import fields from '../engine/fields.json' with { type: 'json' }
import { choices, outputColumns } from '../engine/actions.mjs'
import type { Graph, Step } from './model.ts'

const spec = (label: string, icon: LucideIcon, tone: string, hint: string) => ({
  label,
  icon,
  tone,
  hint,
})
export const additions = {
  githubCommits: spec('GitHub commits', GitCommitHorizontal, 'mint', 'Read recent public commits'),
  githubIssues: spec('GitHub issues', CircleDot, 'mint', 'Read open issues without PRs'),
  githubReleases: spec('GitHub releases', Tag, 'mint', 'List published releases'),
  jsonInput: spec('JSON input', FileJson, 'mint', 'Load an array of records'),
  filter: spec('Filter', Funnel, 'violet', 'Keep only matching rows'),
  validate: spec('Validate', BadgeCheck, 'violet', 'Route valid and invalid values'),
  duplicates: spec('Find duplicates', CopyCheck, 'violet', 'Route repeats separately'),
  sort: spec('Sort', ArrowDownAZ, 'cyan', 'Order by text or amount'),
  limit: spec('Limit', ListEnd, 'cyan', 'Keep the first or last rows'),
  fill: spec('Fill blanks', PaintBucket, 'peach', 'Supply missing values'),
  replace: spec('Find and replace', Replace, 'peach', 'Replace literal text in a field'),
  mask: spec('Mask values', EyeOff, 'peach', 'Hide all or part of a value'),
  date: spec('Date bucket', CalendarDays, 'cyan', 'Group ISO dates by day, month or year'),
  calculate: spec('Calculate', Calculator, 'cyan', 'Do maths with two numeric fields'),
  compose: spec('Compose text', TextCursorInput, 'cyan', 'Build a message from columns'),
  summarize: spec('Summarize', Sigma, 'cyan', 'Group, count, sum or average'),
  rename: spec('Rename column', PenLine, 'peach', 'Change a field name'),
  drop: spec('Remove column', Columns2, 'peach', 'Exclude a field from results'),
  jsonOutput: spec('JSON output', Braces, 'blue', 'Export an array of objects'),
  markdown: spec('Markdown report', FileText, 'blue', 'Export a table for README files'),
} satisfies Record<keyof typeof fields, ReturnType<typeof spec>>
export const labels: Record<string, string> = {
  repo: 'Public repository',
  column: 'Column',
  match: 'Match',
  query: 'Value',
  check: 'Check for',
  order: 'Order',
  take: 'Keep',
  count: 'Row count',
  fallback: 'Default value',
  find: 'Find',
  replacement: 'Replace with',
  visibility: 'Reveal',
  period: 'Precision',
  operation: 'Operation',
  second: 'Second column',
  name: 'Result column',
  pattern: 'Text template',
  metric: 'Measure',
  measure: 'Numeric column',
}
export const controls = (kind: string): string[] =>
  Object.hasOwn(fields, kind) ? fields[kind as keyof typeof fields] : []
export const isColumn = (name: string) => ['column', 'second', 'measure'].includes(name)
export function initialConfig(kind: string, columns: string[]) {
  const defaults: Record<string, string> = {
    count: '10',
    name: kind === 'summarize' ? 'Total' : kind === 'compose' ? 'Message' : 'Result',
    pattern: columns.length ? '{{' + columns[0] + '}}' : '',
    second: columns[1] || '',
    column: columns[0] || '',
    measure: columns[1] || '',
  }
  return Object.fromEntries(controls(kind).map((k) => [k, choices[k]?.[0] ?? defaults[k] ?? '']))
}
// Follow only the first incoming edge. Merge checks the other inputs at run time.
export function columnsBefore(graph: Graph, id: string, base: string[]) {
  const path: Step[] = []
  const seen = new Set<string>()
  while (!seen.has(id)) {
    seen.add(id)
    const parent = graph.links.find((l) => l.to === id)?.from
    const node = graph.steps.find((n) => n.id === parent)
    if (!node) break
    path.unshift(node)
    id = node.id
  }
  return path.reduce<string[]>((columns, step) => outputColumns(columns, step), base)
}
export const categories = {
  Inputs: ['source', 'jsonInput', 'githubCommits', 'githubIssues', 'githubReleases'],
  Routing: ['split', 'switch', 'merge', 'filter', 'validate', 'duplicates'],
  Data: ['sort', 'limit', 'calculate', 'summarize', 'compose', 'date', 'rename', 'drop'],
  Cleanup: ['trim', 'unique', 'transform', 'replace', 'fill', 'mask'],
  ML: ['cluster', 'outlier'],
  Outputs: ['output', 'jsonOutput', 'markdown'],
} as const
