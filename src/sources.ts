import { fromRecords } from '../engine/records.mjs'
import type { Sheet, Step } from './model.ts'

export const feeds = {
  githubCommits: { path: 'commits', columns: ['SHA', 'Message', 'Author', 'Date', 'URL'] },
  githubIssues: {
    path: 'issues',
    columns: ['Number', 'Title', 'Author', 'Comments', 'Created', 'URL'],
  },
  githubReleases: { path: 'releases', columns: ['Tag', 'Title', 'Published', 'Prerelease', 'URL'] },
}
export function isFeed(step: Step): step is Step & { kind: keyof typeof feeds } {
  return Object.hasOwn(feeds, step.kind)
}
export function repository(value: string) {
  const slug = value.trim()
  if (!/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i.test(slug) || /\/\.{1,2}$/.test(slug))
    throw Error('Enter owner/repository without a URL or token.')
  return slug
}
type PublicItem = {
  sha?: string
  commit?: { message: string; author?: { date: string } }
  author?: { login: string }
  number?: number
  title?: string
  user?: { login: string }
  comments?: number
  created_at?: string
  tag_name?: string
  name?: string
  published_at?: string
  prerelease?: boolean
  html_url?: string
  pull_request?: unknown
}
export async function fetchFeed(step: Step, request = fetch): Promise<Sheet> {
  if (!isFeed(step)) throw Error('Select a GitHub source.')
  const repo = repository(step.config?.repo ?? '')
  const { path, columns } = feeds[step.kind]
  const response = await request(
    'https://api.github.com/repos/' + repo + '/' + path + '?per_page=30',
    {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    },
  )
  if (!response.ok)
    throw Error(
      [403, 429].includes(response.status)
        ? 'GitHub limited this request. Try later.'
        : 'Cannot read this public repository. Check owner and name.',
    )
  const data: PublicItem[] = await response.json()
  if (!Array.isArray(data)) throw Error('Invalid GitHub response.')
  const rows = data
    .slice(0, 30)
    .filter((item) => path !== 'issues' || !item.pull_request)
    .map((item) => {
      const values =
        path === 'commits'
          ? [
              item.sha?.slice(0, 10),
              item.commit?.message?.split('\n')[0],
              item.author?.login,
              item.commit?.author?.date,
              item.html_url,
            ]
          : path === 'issues'
            ? [
                item.number,
                item.title,
                item.user?.login,
                item.comments,
                item.created_at,
                item.html_url,
              ]
            : [item.tag_name, item.name, item.published_at, item.prerelease, item.html_url]
      return values.map((v) => String(v ?? '').slice(0, 1024))
    })
  if (!rows.length) throw Error('No matching ' + path + ' in the first page of public results.')
  return { columns, rows, filename: repo + ' · ' + path }
}
export function parseRecords(raw: string, filename: string): Sheet {
  let records
  try {
    records = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    throw Error('Invalid JSON. Choose an array of objects.')
  }
  return { filename, ...fromRecords(records) }
}
