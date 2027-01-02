import type { DeviceId, EntryId } from '../id.ts'
import { isRecord } from '../json.ts'
import type { Arrival, Saving, Store, Stored } from '../save.ts'
import type { Row } from '../tables.ts'
import { madeUpId } from './made-up.ts'

/** For tests. A store that can be closed and opened again. Each case gets a new one, which is empty */
export type Bench = {
  /** Opens what was saved so far, as when the app starts. Nobody uses what was opened before it any more */
  readonly open: () => Promise<Store>
  /**
   * Closes the app after so many more writes, until it is opened again. The save that is under way ends in an error.
   * A real store counts what it sends to its database, the end of the transaction included.
   */
  readonly closeAfter: (writes: number) => void
}
type Make = () => Promise<Bench>

/** All that a store gave back as one text, in which no order has a say */
export const textOf = ({ saves, entries, tables }: Stored): string => {
  const rows = [...tables].flatMap(([table, own]) =>
    [...own].map(([key, row]) => [table, key, row]),
  )
  const sorted = (_: string, held: unknown) =>
    isRecord(held)
      ? Object.fromEntries(Object.entries(held).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : held
  const lines = (list: readonly unknown[]) =>
    list.map((one) => JSON.stringify(one, sorted)).toSorted()
  return [`${saves} saves`, ...lines(entries), ...lines(rows)].join('\n')
}

const same = (found: unknown, wanted: unknown) => {
  if (found !== wanted) throw new Error(`found\n${String(found)}\ninstead of\n${String(wanted)}`)
}
const fails = (saved: Promise<unknown>) =>
  saved.then(
    () => false,
    () => true,
  )

const entry = (name: string, text = `{"made":"${name}"}`): Arrival => ({
  id: madeUpId(name) as EntryId,
  text,
  device: madeUpId('phone') as DeviceId,
})
const put = (table: string, key: string, row: Row) => ({ table, key, row })
const stored = (saves: number, entries: readonly Arrival[], rows: Saving['put']): string => {
  const tables = new Map<string, Map<string, Row>>()
  for (const { table, key, row } of rows) {
    tables.set(table, (tables.get(table) ?? new Map<string, Row>()).set(key, row))
  }
  return textOf({ saves, entries, tables })
}

const [A, B, C, D] = [entry('A'), entry('B'), entry('C'), entry('D')]
const [one, two] = [put('moves', 'one', { minor: 1 }), put('moves', 'two', { minor: 2 })]
// The same key in two tables is two rows
const cakes = put('made/groups', 'one', { name: 'Cakes' })
const first: Saving = { after: 0, entries: [A, B], put: [one, two, cakes], drop: [] }
const changed = [put('moves', 'one', { name: 'other' }), put('moves', 'new', { minor: 4 })]
const second: Saving = { after: 1, entries: [C, D], put: changed, drop: [two] }
const FIRST = stored(1, [A, B], [one, two, cakes])
const SECOND = stored(2, [A, B, C, D], [...changed, cakes])

const withFirst = async (make: Make) => {
  const bench = await make()
  const store = await bench.open()
  same(await store.save(first), true)
  return { bench, store }
}

/**
 * For tests. What every store has to do, each as a function that throws if it does not. They need no test runner,
 * so they can also run on a phone.
 */
export const STORE_CASES: Readonly<Record<string, (make: Make) => Promise<void>>> = {
  'is empty at first': async (make) => {
    const store = await (await make()).open()
    same(textOf(await store.read()), '0 saves')
  },

  'gives back all that was saved letter for letter, also once it is opened again': async (make) => {
    const odd = ['', ' {"a" : 1.50}\n', '\\ " \' ñ 🍰', 'a\0b', '\uFEFFa', '\u00E9', 'e\u0301']
    const list = [0.1, -9_007_199_254_740_991, 1e300, 5e-324, true, null, [], {}, [[...odd]]]
    const row: Row = { list, ...JSON.parse('{"__proto__":{"b":1,"a":2},"10":"1"}') }
    const entries = odd.map((text, at) => entry(`odd ${at}`, text))
    // Some of these keys look alike, or would be equal as numbers or without their case
    const rows = [...odd, 'A', 'a', '1', '01', '1.0'].map((key) => put('made/🍰', key, row))
    const bench = await make()
    const store = await bench.open()
    same(await store.save({ after: 0, entries, put: rows, drop: [] }), true)
    same(textOf(await store.read()), stored(1, entries, rows))
    same(textOf(await (await bench.open()).read()), stored(1, entries, rows))
  },

  'puts a row in the place of the one with its key, drops one, and leaves the others': async (
    make,
  ) => {
    const { store } = await withFirst(make)
    same(textOf(await store.read()), FIRST)
    same(await store.save(second), true)
    same(textOf(await store.read()), SECOND)
  },

  'says false and changes nothing if there was another save in the meantime': async (make) => {
    const { store } = await withFirst(make)
    for (const after of [0, 2]) same(await store.save({ ...second, after }), false)
    same(textOf(await store.read()), FIRST)
    // Two at the same time
    const both = await Promise.all([store.save(second), store.save({ ...second, entries: [] })])
    same(both.filter(Boolean).length, 1)
  },

  'refuses an entry whose ID is there already, and saves nothing else with it': async (make) => {
    for (const again of [A, { ...A, text: 'another' }]) {
      const { bench, store } = await withFirst(make)
      same(await fails(store.save({ ...second, entries: [C, again] })), true)
      same(textOf(await (await bench.open()).read()), FIRST)
    }
  },

  'saves all of it or nothing, wherever the app closes': async (make) => {
    for (let writes = 0, isClosed = true; isClosed; writes++) {
      const { bench, store } = await withFirst(make)
      bench.closeAfter(writes)
      isClosed = await fails(store.save(second))
      // Before the first write, and so at least once, there is nothing of it
      if (writes === 0) same(isClosed, true)
      const again = await bench.open()
      const found = textOf(await again.read())
      if (writes === 0 || found !== SECOND) same(found, FIRST)
      if (!isClosed) same(found, SECOND)
      // It goes on from there
      if (found === FIRST) same(await again.save(second), true)
      same(textOf(await again.read()), SECOND)
    }
  },
}
