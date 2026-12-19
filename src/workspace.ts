import type { SupabaseClient } from '@supabase/supabase-js'
import { decodeWorkflow, encodeWorkflow, type Graph } from './model.ts'

export type Summary = { name: string; rows: number; success: boolean; scheduled?: boolean }
type Stamp = { id: string; created_at: string }
export type Receipt = Stamp & Summary
export type Version = Stamp & { document: ReturnType<typeof toDocument> }
export type Collection = { snapshots: Version[]; runs: Receipt[] }
export type Workspace = {
  list(): Promise<Collection>
  save(graph: Graph): Promise<void>
  remove(id: string): Promise<void>
  record(run: Summary): Promise<void>
  clearHistory(): Promise<void>
}
const limit = 'Workflow limit reached. Remove a snapshot before saving another.'
const storageKey = 'flowforge.workspace.v1'

function toDocument(graph: Graph): { format: string; graph: Graph } {
  if (!graph.name.trim()) throw Error('Give your workflow a name before saving.')
  return JSON.parse(encodeWorkflow(graph))
}
function summary(item: Summary) {
  const { name, rows, success } = item
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 54 ||
    !Number.isInteger(rows) ||
    rows < 1 ||
    rows > 2000 ||
    typeof success !== 'boolean'
  )
    throw Error('Invalid run summary.')
  return { name, rows, success, ...(item.scheduled === true ? { scheduled: true } : {}) }
}
function stamp() {
  return { id: crypto.randomUUID(), created_at: new Date().toISOString() }
}
function metadata(item: Stamp) {
  if (!item || typeof item.id !== 'string' || !Number.isFinite(Date.parse(item.created_at)))
    throw Error('Invalid time or identifier.')
  return { id: item.id, created_at: item.created_at }
}
// Treat both local and remote data as untrusted. Reuse the file format check on every read.
function validate({ snapshots, runs }: Collection): Collection {
  return {
    snapshots: snapshots.map((item) => ({
      ...metadata(item),
      document: toDocument(decodeWorkflow(JSON.stringify(item.document))),
    })),
    runs: runs.map((item) => ({ ...metadata(item), ...summary(item) })),
  }
}
export function deviceWorkspace(getStorage: () => Storage = () => window.localStorage): Workspace {
  function read(): Collection {
    const raw = getStorage().getItem(storageKey)
    if (!raw) return { snapshots: [], runs: [] }
    try {
      return validate(JSON.parse(raw))
    } catch {
      throw Error('Cannot read the saved workspace. Existing data has been left intact.')
    }
  }
  async function change(edit: (collection: Collection) => void) {
    function apply() {
      const collection = read()
      edit(collection)
      try {
        getStorage().setItem(storageKey, JSON.stringify(collection))
      } catch {
        throw Error('Browser storage is full or blocked. Export your workflow from Templates.')
      }
    }
    if (globalThis.navigator?.locks) await navigator.locks.request(storageKey, async () => apply())
    else apply()
  }
  return {
    async list() {
      return read()
    },
    save(graph) {
      const document = toDocument(graph)
      return change(({ snapshots }) => {
        if (snapshots.length >= 40) throw Error(limit)
        snapshots.unshift({ ...stamp(), document })
      })
    },
    remove(id) {
      return change((c) => {
        c.snapshots = c.snapshots.filter((s) => s.id !== id)
      })
    },
    record(item) {
      const run = summary(item)
      return change((c) => {
        c.runs = [{ ...stamp(), ...run }, ...c.runs.slice(0, 29)]
      })
    },
    clearHistory() {
      return change((c) => {
        c.runs = []
      })
    },
  }
}

// Reads and deletes are scoped even if the session changes while a tab is open.
// An explicit owner on writes makes PostgreSQL reject stale cross-tab requests.
export function accountWorkspace(client: SupabaseClient, owner: string): Workspace {
  const check = (error: { message: string } | null) => {
    if (error)
      throw Error(
        error.message.includes('Workflow limit')
          ? limit
          : 'Cloud request failed. Check your connection and sign in again if needed.',
      )
  }
  async function ensureAccount() {
    const { data, error } = await client.auth.getSession()
    if (error || data.session?.user.id !== owner)
      throw Error('Account changed. Reopen your workspace.')
  }
  return {
    async list() {
      const [snapshots, runs] = await Promise.all([
        client
          .from('workflow_snapshots')
          .select('id,created_at,document')
          .eq('owner_id', owner)
          .order('created_at', { ascending: false })
          .order('ordinal', { ascending: false })
          .limit(40),
        client
          .from('run_summaries')
          .select('id,created_at,name,rows,success,scheduled')
          .eq('owner_id', owner)
          .order('created_at', { ascending: false })
          .order('ordinal', { ascending: false })
          .limit(30),
      ])
      check(snapshots.error)
      check(runs.error)
      return validate({ snapshots: snapshots.data ?? [], runs: runs.data ?? [] })
    },
    async save(graph) {
      const document = toDocument(graph)
      await ensureAccount()
      check((await client.from('workflow_snapshots').insert({ owner_id: owner, document })).error)
    },
    async remove(id) {
      check(
        (await client.from('workflow_snapshots').delete().eq('owner_id', owner).eq('id', id)).error,
      )
    },
    async record(item) {
      const clean = summary(item)
      await ensureAccount()
      check((await client.from('run_summaries').insert({ owner_id: owner, ...clean })).error)
    },
    async clearHistory() {
      check((await client.from('run_summaries').delete().eq('owner_id', owner)).error)
    },
  }
}
