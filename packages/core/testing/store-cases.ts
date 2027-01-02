import type { DeviceId, EntryId } from '../id.ts'
import { isRecord } from '../json.ts'
import type { Arrival, Saving, Store, Stored } from '../save.ts'
import type { Row } from '../tables.ts'
import { madeUpId, madeUpText } from './made-up.ts'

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

const entry = (name: string, text = `{"made":"${name}"}`, device = 'phone'): Arrival => ({
  id: madeUpId(name) as EntryId,
  text,
  device: madeUpId(device) as DeviceId,
})
const put = (table: string, key: string, row: Row) => ({ table, key, row })
const saving = (after: number, more: Partial<Saving>): Saving => ({
  ...{ after, entries: [], put: [], drop: [] },
  ...more,
})

/** What a store has to hold after these, one after the other, as textOf() has it */
const sumOf = (...savings: readonly Saving[]): string => {
  const tables = new Map<string, Map<string, Row>>()
  for (const one of savings) {
    for (const { table, key, row } of one.put) {
      tables.set(table, (tables.get(table) ?? new Map<string, Row>()).set(key, row))
    }
    for (const { table, key } of one.drop) tables.get(table)?.delete(key)
  }
  const entries = savings.flatMap((one) => one.entries)
  return textOf({ saves: savings.length, entries, tables })
}

const cash = { currency: madeUpId('peso'), minor: 325_000 }
// More than 32 bits can hold, as 30,000,000.00 is, and the most that an entry can name
const large = { ...cash, minor: 3_000_000_000 }
const most = { ...cash, minor: -999_999_999_999_999 }

// Two devices, and the same keys in two tables. Of a row that is dropped, the one in the other table stays
const first = saving(0, {
  entries: [entry('A'), entry('B', undefined, 'tablet'), entry('C')],
  put: [
    put('moves', 'one', { amount: cash, isIn: true }),
    put('moves', 'two', { amount: large }),
    put('made/groups', 'one', { name: 'Cakes' }),
    put('made/groups', 'two', { name: 'Tea' }),
  ],
})
const second = saving(1, {
  entries: [entry('D', undefined, 'tablet'), entry('E')],
  put: [put('moves', 'one', { amount: large }), put('moves', 'new', { sides: [cash, most] })],
  drop: [{ table: 'moves', key: 'two' }],
})
const onlyEntries = saving(1, { entries: [entry('D', '{"a":', 'tablet'), entry('E')] })
const onlyRows = saving(1, { put: second.put, drop: second.drop })
const onlyDrop = saving(1, { drop: second.drop })
const oneRow = saving(1, { put: [put('moves', 'one', { amount: large })] })

/** The store gets a copy. If it changes that, what a case compares with stays as it was */
const save = (store: Store, one: Saving): Promise<boolean> =>
  store.save(JSON.parse(JSON.stringify(one)) as Saving)

const begin = async (make: Make) => {
  const bench = await make()
  const store = await bench.open()
  same(await save(store, first), true)
  return { bench, store }
}
const reopened = async (bench: Bench) => textOf(await (await bench.open()).read())

/**
 * For tests. What every store has to do, each as a function that throws if it does not. They need no test runner,
 * so they can also run on a phone. store-cases.test.ts has faulty stores, and each of them fails in one of these.
 */
export const STORE_CASES: Readonly<Record<string, (make: Make) => Promise<void>>> = {
  'is empty at first': async (make) => {
    same(await reopened(await make()), sumOf())
  },

  'gives back all that was saved letter for letter': async (make) => {
    const odd = [
      '',
      ' {"a" : 1.50}\n',
      '\\ " \' ñ 🍰',
      'a\0b',
      '\uFEFFa',
      '\u00E9',
      'e\u0301',
      '01',
    ]
    const list = [0.1, -9_007_199_254_740_991, 1e300, 5e-324, true, null, [], {}, [[...odd]]]
    const empty = { isIn: false, minor: 0, name: '', none: null }
    const row: Row = { list, empty, ...JSON.parse('{"__proto__":{"b":1,"a":2},"10":"1"}') }
    const all = saving(0, {
      entries: odd.map((text, at) => entry(`odd ${at}`, text)),
      // Some of these keys look alike, or would be equal as numbers or without their case
      put: [...odd, 'A', 'a', '1', '1.0'].map((key) => put('made/🍰', key, row)),
    })
    const bench = await make()
    const store = await bench.open()
    same(await save(store, all), true)
    same(textOf(await store.read()), sumOf(all))
    same(await reopened(bench), sumOf(all))
  },

  'keeps an entry that comes alone with its rows, however long its text is': async (make) => {
    // The longest name and note that a purchase can have
    const words = { name: '₱'.repeat(200), note: '🍰'.repeat(1000) }
    const typed = { account: madeUpId('cash'), amount: large, day: '2027-01-11', ...words }
    const purchase = madeUpText('expense', typed, 0)
    // The most bytes that an entry can have, and more, because what cannot be right is kept as well
    for (const text of [purchase, 'a'.repeat(65_536), 'ñ'.repeat(100_000)]) {
      const alone = saving(1, {
        entries: [entry('D', text, 'tablet')],
        put: [put('moves', 'one', { amount: large }), put('moves', 'new', { amount: cash })],
      })
      const { bench, store } = await begin(make)
      same(await save(store, alone), true)
      same(await reopened(bench), sumOf(first, alone))
    }
  },

  'keeps thousands that come in one save': async (make) => {
    const names = Array.from({ length: 5000 }, (_, at) => `${at}`)
    const entries = names.map((name, at) => entry(name, undefined, at % 2 ? 'phone' : 'tablet'))
    const all = saving(0, { entries, put: names.map((name) => put('moves', name, { name })) })
    const less = saving(1, { drop: names.slice(1).map((key) => ({ table: 'moves', key })) })
    const bench = await make()
    for (const some of [[all], [all, less]]) {
      same(await save(await bench.open(), some.at(-1)!), true)
      same(await reopened(bench), sumOf(...some))
    }
  },

  'changes what a save says and nothing else, also if that is only entries or only rows': async (
    make,
  ) => {
    for (const next of [second, onlyEntries, onlyRows, onlyDrop, oneRow]) {
      const { bench, store } = await begin(make)
      same(await save(store, next), true)
      same(textOf(await store.read()), sumOf(first, next))
      same(await reopened(bench), sumOf(first, next))
      // And a row that was dropped can come back
      const back = saving(2, { put: first.put })
      same(await save(await bench.open(), back), true)
      same(await reopened(bench), sumOf(first, next, back))
    }
  },

  'says false and changes nothing if the save is not worked out from the last one': async (
    make,
  ) => {
    const { bench, store } = await begin(make)
    const other = saving(0, { entries: [entry('F')], put: second.put, drop: second.drop })
    // The first of these is tried again, and its IDs are there already. That is no error
    for (const old of [first, other, { ...other, after: 2 }]) same(await save(store, old), false)
    same(await reopened(bench), sumOf(first))
    const again = await bench.open()
    same(await save(again, second), true)
    for (const old of [second, first, onlyRows]) same(await save(again, old), false)
    same(await reopened(bench), sumOf(first, second))
  },

  'keeps all of one and nothing of the other, if two different saves come at once': async (
    make,
  ) => {
    const other = saving(1, {
      entries: [entry('F'), entry('G', undefined, 'tablet')],
      put: [put('moves', 'one', { amount: most }), put('moves', 'other', { amount: cash })],
      drop: [{ table: 'made/groups', key: 'one' }],
    })
    for (const pair of [
      [second, other],
      [other, second],
      [onlyEntries, onlyRows],
    ]) {
      const { bench, store } = await begin(make)
      // What is read meanwhile is as one save left it, and not in between
      const early = store.read()
      const saves = pair.map((one) => save(store, one))
      const late = store.read()
      const said = await Promise.all(saves)
      same(said.filter(Boolean).length, 1)
      const all = sumOf(first, pair[said.indexOf(true)]!)
      for (const found of [textOf(await early), textOf(await late)]) {
        if (found !== sumOf(first)) same(found, all)
      }
      same(textOf(await store.read()), all)
      same(await reopened(bench), all)
    }
  },

  'refuses an entry whose ID is there already, and saves nothing else with it': async (make) => {
    for (const again of [entry('A'), entry('A', 'another')]) {
      const { bench, store } = await begin(make)
      same(await fails(save(store, { ...second, entries: [entry('D'), again] })), true)
      same(await reopened(bench), sumOf(first))
    }
  },

  'saves all of it or nothing, wherever the app closes': async (make) => {
    for (const next of [second, onlyEntries, onlyRows]) {
      const [before, after] = [sumOf(first), sumOf(first, next)]
      for (let writes = 0, isClosed = true; isClosed; writes++) {
        const { bench, store } = await begin(make)
        bench.closeAfter(writes)
        isClosed = await fails(save(store, next))
        // Before the first write, and so at least once, there is nothing of it
        if (writes === 0) same(isClosed, true)
        const found = await reopened(bench)
        if (writes === 0 || found !== after) same(found, before)
        if (!isClosed) same(found, after)
        // It goes on from there
        if (found === before) same(await save(await bench.open(), next), true)
        same(await reopened(bench), after)
      }
    }
  },
}
