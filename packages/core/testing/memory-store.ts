import type { EntryId } from '../id.ts'
import type { Arrival, Store } from '../save.ts'
import type { Row } from '../tables.ts'
import type { Bench } from './store-cases.ts'

/** For tests. The simple store, in memory. It holds texts as a file would, so nobody can change a row from outside */
export const memoryBench = (): Bench => {
  let file = { saves: 0, entries: new Map<EntryId, string>(), rows: new Map<string, string>() }
  let left = Number.POSITIVE_INFINITY
  // Each write can be the one before which the app closes, and then none after it happens either
  const write = () => {
    if (left <= 0) throw new Error('the app was closed')
    left--
  }
  const store: Store = {
    read: async () => {
      const tables = new Map<string, Map<string, Row>>()
      for (const [place, row] of file.rows) {
        const [table, key] = JSON.parse(place) as [string, string]
        const rows = tables.get(table) ?? new Map<string, Row>()
        tables.set(table, rows.set(key, JSON.parse(row) as Row))
      }
      const entries = Array.from(file.entries.values(), (one) => JSON.parse(one) as Arrival)
      return { saves: file.saves, entries, tables }
    },
    save: async ({ after, entries, put, drop }) => {
      if (after !== file.saves) return false
      const next = { saves: after + 1, entries: new Map(file.entries), rows: new Map(file.rows) }
      for (const one of entries) {
        write()
        if (next.entries.has(one.id)) throw new Error('an entry with this ID is there already')
        next.entries.set(one.id, JSON.stringify(one))
      }
      for (const { table, key, row } of put) {
        write()
        next.rows.set(JSON.stringify([table, key]), JSON.stringify(row))
      }
      for (const { table, key } of drop) {
        write()
        next.rows.delete(JSON.stringify([table, key]))
      }
      write()
      file = next
      // It can also close right after everything was saved, before it can say so
      write()
      return true
    },
  }
  return {
    open: async () => {
      left = Number.POSITIVE_INFINITY
      return store
    },
    closeAfter: (writes) => {
      left = writes
    },
  }
}
