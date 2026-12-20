import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execute } from '../engine/flow.mjs'
import { fetchFeed, parseRecords, repository } from '../src/sources.ts'
import { renderReport } from '../src/exports.ts'
import { palette, specs, encodeWorkflow, decodeWorkflow, template } from '../src/model.ts'
import { columnsBefore } from '../src/catalog.ts'
import sales from '../engine/sales.json' with { type: 'json' }
const node = (id, kind, config) => ({ id, name: id, kind, config })
const link = (from, to, port = 'out') => ({ from, to, port })
function series(steps, rows, columns = ['a', 'b']) {
  const nodes = [
    node('input', 'jsonInput'),
    ...steps.map(([kind, config], i) => node('s' + i, kind, config)),
    node('end', 'jsonOutput'),
  ]
  return execute({
    nodes,
    links: nodes.slice(1).map((n, i) => link(nodes[i].id, n.id)),
    rows,
    columns,
  }).results[0]
}
function split(kind, config, values) {
  return execute({
    columns: ['a'],
    rows: values.map((v) => [v]),
    nodes: [
      node('input', 'source'),
      node('gate', kind, config),
      node('pass', 'output'),
      node('rest', 'markdown'),
    ],
    links: [link('input', 'gate'), link('gate', 'pass', 'yes'), link('gate', 'rest', 'no')],
  }).results.map((r) => r.rows.flat())
}
test('all thirty node kinds are accessible from the picker exactly once', () => {
  assert.equal(palette.length, 30)
  assert.deepEqual(new Set(palette), new Set(Object.keys(specs)))
})
test('sales workflow derives columns for downstream operations and preserves source data', () => {
  const copy = structuredClone(sales)
  const result = execute(copy)
  assert.deepEqual(result.results[0], {
    id: 'report',
    columns: ['City', 'Revenue'],
    rows: [
      ['Pune', '2600'],
      ['Mumbai', '2250'],
      ['Kolhapur', '1250'],
    ],
  })
  assert.deepEqual(copy, sales)
  const graph = decodeWorkflow(encodeWorkflow(template(6)))
  assert.deepEqual(columnsBefore(graph, 'cities', copy.columns), [...copy.columns, 'Amount'])
  assert.deepEqual(columnsBefore(graph, 'best', copy.columns), ['City', 'Revenue'])
})
test('sort, filter and last N understand rupees and ignore invalid comparisons', () => {
  const rows = [
    ['a', '₹1,500'],
    ['b', 'bad'],
    ['c', '900'],
    ['d', 'INR 1,000'],
  ]
  const output = series(
    [
      ['filter', { column: 'b', match: 'at least', query: '900' }],
      ['sort', { column: 'b', order: 'largest first' }],
      ['limit', { count: '2', take: 'last' }],
    ],
    rows,
  )
  assert.deepEqual(output.rows, [rows[3], rows[2]])
  assert.throws(() => series([['limit', { count: '0', take: 'first' }]], rows), /2,000/)
})
test('cleaning, masking, renaming and removing fields', () => {
  const output = series(
    [
      ['fill', { column: 'a', fallback: 'unknown' }],
      ['replace', { column: 'a', find: '.', replacement: '-' }],
      ['mask', { column: 'b', visibility: 'email domain' }],
      ['rename', { column: 'b', name: 'Contact' }],
      ['drop', { column: 'a' }],
    ],
    [
      ['a.b', 'a@example.invalid'],
      [' ', 'invalid'],
    ],
  )
  assert.deepEqual(output.columns, ['Contact'])
  assert.deepEqual(output.rows, [['•••@example.invalid'], ['••••']])
  assert.deepEqual(
    series(
      [
        ['fill', { column: 'a', fallback: 'X' }],
        ['replace', { column: 'a', find: '.', replacement: '$&' }],
      ],
      [
        [' ', '1'],
        ['A.B', '2'],
      ],
    ).rows,
    [
      ['X', '1'],
      ['A$&B', '2'],
    ],
  )
})
test('route invalid dates, email shape and repeated keys to separate outputs', () => {
  assert.deepEqual(
    split('validate', { column: 'a', check: 'date' }, ['2024-02-29', '2025-02-29']),
    [['2024-02-29'], ['2025-02-29']],
  )
  assert.deepEqual(
    split('validate', { column: 'a', check: 'email' }, ['a@example.invalid', 'x@@y.z']),
    [['a@example.invalid'], ['x@@y.z']],
  )
  assert.deepEqual(split('duplicates', { column: 'a' }, ['A', ' a ', '', '']), [
    [' a '],
    ['A', '', ''],
  ])
})
test('calculate and compose fields without executing code', () => {
  const out = series(
    [
      ['calculate', { column: 'b', operation: 'divide', second: 'a', name: 'ratio' }],
      ['compose', { pattern: '{{b}} / {{a}} = {{ratio}}', name: 'note' }],
    ],
    [['4', '5']],
  )
  assert.equal(out.rows[0][3], '5 / 4 = 1.25')
  assert.throws(
    () =>
      series(
        [['calculate', { column: 'b', operation: 'divide', second: 'a', name: 'c' }]],
        [['0', '1']],
      ),
    /zero/,
  )
  assert.throws(
    () => series([['compose', { pattern: '{{missing}}', name: 'c' }]], [['0', '1']]),
    /Unknown column/,
  )
  assert.throws(
    () => series([['compose', { pattern: '{{b}}{{b}}', name: 'c' }]], [['0', 'x'.repeat(2200)]]),
    /4,096/,
  )
})
test('grouped date summaries work for all five measures', () => {
  for (const [metric, expected] of Object.entries({
    count: '2',
    sum: '12',
    maximum: '9',
    minimum: '3',
    average: '6',
  })) {
    const out = series(
      [
        ['date', { column: 'a', period: 'month' }],
        ['summarize', { column: 'a', measure: 'b', metric, name: 'total' }],
      ],
      [
        ['2025-03-03', '9'],
        ['2025-03-10T03:30:00Z', '3'],
      ],
    )
    assert.deepEqual(out.rows, [['2025-03', expected]])
  }
})
test('merging unequal branch headers fails explicitly', () => {
  const nodes = [
    node('input', 'source'),
    node('split', 'duplicates', { column: 'a' }),
    node('drop', 'drop', { column: 'a' }),
    node('merge', 'merge'),
    node('out', 'output'),
  ]
  const links = [
    link('input', 'split'),
    link('split', 'drop', 'yes'),
    link('split', 'merge', 'no'),
    link('drop', 'merge'),
    link('merge', 'out'),
  ]
  assert.throws(
    () => execute({ columns: ['a', 'b'], rows: [['A', '1']], nodes, links }),
    /identical columns/,
  )
})
test('JSON import preserves sparse keys and neutralizes nested values', () => {
  const sheet = parseRecords('[{"id":5,"a":null},{"b":false,"id":6}]', 'tasks.json')
  assert.deepEqual(sheet.rows, [
    ['5', '', ''],
    ['6', '', 'false'],
  ])
  assert.deepEqual(JSON.parse(renderReport('jsonOutput', sheet.columns, sheet.rows))[1], {
    id: '6',
    a: '',
    b: 'false',
  })
  assert.throws(() => parseRecords('[{"a":[1]}]', 'nested.json'), /plain text/)
  assert.throws(() => parseRecords('[]', 'empty.json'), /array/)
  assert.equal(renderReport('markdown', ['x'], [['<tag>']]).includes('<tag>'), false)
})
test('GitHub inputs use a fixed public endpoint, no auth and ignore PRs in issues', async () => {
  for (const repo of [
    'a/..',
    'a/.',
    'x/y?key=abc',
    'user/one/two',
    'https://example.com',
    'owner/../repo',
  ])
    assert.throws(() => repository(repo))
  const create = (kind) => node('input', kind, { repo: 'team/project' })
  for (const [kind, path, fixture, expected] of [
    [
      'githubCommits',
      'commits',
      [
        {
          sha: '1234567890abcdef',
          commit: { message: 'A title\nBody', author: { date: '2026-01-01' } },
        },
      ],
      ['1234567890', 'A title', '', '2026-01-01', ''],
    ],
    [
      'githubIssues',
      'issues',
      [
        { number: 3, pull_request: {} },
        { number: 7, title: 'Fix', comments: 0 },
      ],
      ['7', 'Fix', '', '0', '', ''],
    ],
    [
      'githubReleases',
      'releases',
      [{ tag_name: 'v1', prerelease: false }],
      ['v1', '', '', 'false', ''],
    ],
  ]) {
    const data = await fetchFeed(create(kind), async (url, options) => {
      assert.equal(url, 'https://api.github.com/repos/team/project/' + path + '?per_page=30')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error')
      assert.equal(options.headers, undefined)
      return Response.json(fixture)
    })
    assert.deepEqual(data.rows, [expected])
  }
  await assert.rejects(
    fetchFeed(create('githubIssues'), async () => Response.json([])),
    /No matching/,
  )
  await assert.rejects(
    fetchFeed(create('githubCommits'), async () => new Response('', { status: 429 })),
    /limited/,
  )
})
