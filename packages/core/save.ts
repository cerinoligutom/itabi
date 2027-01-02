import { readEntry } from './entry.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'
import { isRecord } from './json.ts'
import type { Kinds } from './kinds.ts'
import { merge } from './merge.ts'
import { fillTables, isWhole, type Row, type Table } from './tables.ts'

/** An entry as it came, or as it was just written. It is stored like this, and never changes */
export type Arrival = {
  readonly id: EntryId
  /** Letter for letter */
  readonly text: string
  /** The one in the label. The text can lack it, and the sums need it even then */
  readonly device: DeviceId
}
export type Stored = {
  /** How many saves the store has had */
  readonly saves: number
  /** In any order, like the rows */
  readonly entries: readonly Arrival[]
  /** The rows of each table by their keys. A table without rows can be left out */
  readonly tables: ReadonlyMap<string, ReadonlyMap<string, Row>>
}
type Place = { readonly table: string; readonly key: string }
/** What one save changes */
export type Saving = {
  /** The `saves` that this was worked out from */
  readonly after: number
  /** New ones. None of them is there yet */
  readonly entries: readonly Arrival[]
  /** New rows, and those that take the place of the one with their key */
  readonly put: readonly (Place & { readonly row: Row })[]
  readonly drop: readonly Place[]
}
/**
 * The store that the core needs, for one book. STORE_CASES in testing/store-cases.ts are the tests for each one.
 * The two functions are the only way in, because a row that something else changes stays wrong until the next save.
 */
export type Store = {
  /** Everything, as one save left it. What comes back is equal to what was saved */
  readonly read: () => Promise<Stored>
  /**
   * Saves all of it or nothing, also if the app closes halfway, and counts one more save. If there was another save
   * since `after`, it changes nothing and says false. An entry whose ID is there already is an error.
   */
  readonly save: (saving: Saving) => Promise<boolean>
}

/** Whether two rows hold the same. The order of their parts has no say, because a store may have its own */
const isSame = (one: unknown, other: unknown): boolean => {
  if (Array.isArray(one) && Array.isArray(other)) {
    return one.length === other.length && one.every((held, at) => isSame(held, other[at]))
  }
  if (!isRecord(one) || !isRecord(other)) return one === other
  const names = Object.keys(one)
  return (
    names.length === Object.keys(other).length &&
    names.every((name) => Object.hasOwn(other, name) && isSame(one[name], other[name]))
  )
}

/** Those that are not there yet, each once. What is stored is never overwritten */
const newIn = (stored: readonly Arrival[], arrived: readonly Arrival[]): Arrival[] => {
  const known = new Map(stored.map((one) => [one.id, one]))
  const fresh: Arrival[] = []
  for (const one of arrived) {
    const { id, text, device } = one
    const before = known.get(id)
    if (before?.text === text && before.device === device) continue
    // Whoever takes it in has to turn such a copy away. If it were passed over here, nobody would hear of it
    if (before) throw new RangeError('another entry has the same ID')
    // A store would change half a character without a word
    if (![id, text, device].every(isWhole)) throw new RangeError('an entry that cannot be stored')
    known.set(id, one)
    fresh.push(one)
  }
  return fresh
}

/**
 * Saves entries together with every total that they change. All that is stored is read and worked out again, and only
 * the rows that differ are written. So it does not matter how the entries arrive, in what order, or how often, and
 * whoever gets no answer can save the same again. Without an entry, it brings the tables up to date, as after an
 * update of the app. If it throws, all of it is saved or nothing, and no error of the core says what was in an entry.
 *
 * `features` has the kinds of every feature, and `tables` what the features bring, as fillTables() needs them. The
 * rows of a table that no longer comes are dropped.
 */
export const saveEntries = async <Features extends Kinds>(
  store: Store,
  book: { readonly id: BookId; readonly features: Features; readonly tables: readonly Table[] },
  arrived: readonly Arrival[],
): Promise<void> => {
  // A copy, because whoever hands in a list may go on to change it while the store is still reading
  const all = arrived.map(({ id, text, device }) => ({ id, text, device }))
  let isSaved = false
  while (!isSaved) {
    // One after the other, because each try starts from what the save before it left
    const stored = await store.read()
    const fresh = newIn(stored.entries, all)
    const entries = [...stored.entries, ...fresh]
    const readings = new Map(entries.map(({ id, text }) => [id, readEntry(text, book.features)]))
    const labels = new Map(entries.map(({ id, device }) => [id, device]))
    const filled = fillTables(merge(readings, book.id, book.features), labels, book.tables)

    const put: Saving['put'][number][] = []
    for (const [table, rows] of filled) {
      const before = stored.tables.get(table)
      for (const [key, row] of rows) {
        if (!isSame(row, before?.get(key))) put.push({ table, key, row })
      }
    }
    const drop: Place[] = []
    for (const [table, rows] of stored.tables) {
      for (const key of rows.keys()) if (!filled.get(table)?.has(key)) drop.push({ table, key })
    }
    const isChanged = fresh.length + put.length + drop.length > 0
    isSaved = !isChanged || (await store.save({ after: stored.saves, entries: fresh, put, drop }))
  }
}
