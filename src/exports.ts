export function formatFor(kind: string) {
  return kind === 'jsonOutput' ? 'JSON' : kind === 'markdown' ? 'Markdown' : 'CSV'
}
export function renderReport(kind: string, columns: string[], rows: string[][]) {
  if (kind === 'jsonOutput')
    return JSON.stringify(
      rows.map((row) => Object.fromEntries(columns.map((key, i) => [key, row[i]]))),
      null,
      2,
    )
  const escape = (value: string) =>
    value
      .replace(/[\r\n]+/g, ' ')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/[\\|`*_!\[\]~]/g, (ch) => '\\' + ch)
  const line = (row: string[]) => '| ' + row.map(escape).join(' | ') + ' |'
  return [line(columns), line(columns.map(() => '---')), ...rows.map(line)].join('\n') + '\n'
}
