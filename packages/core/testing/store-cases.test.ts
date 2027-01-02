import { describe, expect, test } from 'vitest'

import type { Arrival, Saving, Store } from '../save.ts'
import { memoryBench } from './memory-store.ts'
import { STORE_CASES, type Bench } from './store-cases.ts'

const cases = Object.entries(STORE_CASES)

describe('the simple store', () => {
  test.each(cases)('%s', async (_, run) => {
    await run(async () => memoryBench())
  })
})

/** The simple store with a fault in it, which each bench has for itself */
type Fault = (store: Store) => Store
/** Changes what the store is asked to save */
const asked =
  (change: (saving: Saving, store: Store) => Saving | Promise<Saving>): Fault =>
  (store) => ({ ...store, save: async (saving) => store.save(await change(saving, store)) })
const textsAs = (change: (one: Arrival, all: readonly Arrival[]) => Arrival) =>
  asked((saving) => ({ ...saving, entries: saving.entries.map((one, _, all) => change(one, all)) }))
const rowsAs = (change: (text: string) => string) =>
  asked((saving) => ({
    ...saving,
    put: saving.put.map((one) => ({ ...one, row: JSON.parse(change(JSON.stringify(one.row))) })),
  }))

/** The same JSON without the parts that hold this */
const without = (text: string, held: unknown): string =>
  JSON.stringify(JSON.parse(text, (_, one) => (one === held ? undefined : one)))

/** Two saves that overlap. The fault says what becomes of each, and who hears that it was saved */
const overlapping =
  (fault: (store: Store, one: Saving, other: Saving) => Promise<[boolean, boolean]>): Fault =>
  (store) => {
    let waiting: { saving: Saving; answer: (said: boolean) => void } | undefined
    const save = async (saving: Saving): Promise<boolean> => {
      if (waiting) {
        const { saving: one, answer } = waiting
        waiting = undefined
        const [said, other] = await fault(store, one, saving)
        answer(said)
        return other
      }
      const { promise, resolve } = Promise.withResolvers<boolean>()
      const own = { saving, answer: resolve }
      waiting = own
      // Another one that comes at once is here by then
      for (let turn = 0; turn < 5; turn++) await Promise.resolve()
      if (waiting !== own) return promise
      waiting = undefined
      return store.save(saving)
    }
    return { ...store, save }
  }

const FAULTS: Record<string, Fault> = {
  'gives every entry the device of the first one in its save': textsAs((one, [lead]) => ({
    ...one,
    device: lead!.device,
  })),
  'loses an entry that comes alone': asked((saving) =>
    saving.entries.length === 1 ? { ...saving, entries: [] } : saving,
  ),
  'cuts a text at 255 characters': textsAs((one) => ({ ...one, text: one.text.slice(0, 255) })),
  'cuts a text at 65,535 characters': textsAs((one) => ({
    ...one,
    text: one.text.slice(0, 65_535),
  })),
  'trims a text in what it was given': asked((saving) => {
    for (const one of saving.entries) Object.assign(one, { text: one.text.trim() })
    return saving
  }),
  'loses a part that is false': rowsAs((text) => without(text, false)),
  'loses a part that is 0': rowsAs((text) => without(text, 0)),
  'skips a row that is put alone': asked((saving) =>
    saving.put.length === 1 ? { ...saving, put: [] } : saving,
  ),
  'loses entries that come without a row to put': asked((saving) =>
    saving.put.length ? saving : { ...saving, entries: [] },
  ),
  'loses entries that come without any change of a row': asked((saving) =>
    saving.put.length + saving.drop.length ? saving : { ...saving, entries: [] },
  ),
  'loses rows that come without an entry': asked((saving) =>
    saving.entries.length ? saving : { ...saving, put: [] },
  ),
  'drops nothing without an entry': asked((saving) =>
    saving.entries.length ? saving : { ...saving, drop: [] },
  ),
  'drops nothing without a row to put': asked((saving) =>
    saving.put.length ? saving : { ...saving, drop: [] },
  ),
  'drops a key in every table': asked(async (saving, store) => {
    const names = [...(await store.read()).tables.keys()]
    return {
      ...saving,
      drop: saving.drop.flatMap(({ key }) => names.map((table) => ({ table, key }))),
    }
  }),
  'cuts an amount to 32 bits': rowsAs((text) =>
    text.replaceAll(/"minor":(-?\d+)/g, (_, minor) => `"minor":${Number(minor) | 0}`),
  ),
  'loses the currency beside an amount': rowsAs((text) =>
    text.replaceAll(/"currency":"\w+",/g, ''),
  ),
  'reads a text of digits as a number': textsAs((one) =>
    /^\d+$/.test(one.text) ? { ...one, text: String(Number(one.text)) } : one,
  ),
  'takes only the first 1,000 entries': asked((saving) => ({
    ...saving,
    entries: saving.entries.slice(0, 1000),
  })),
  'takes only the first 1,000 rows': asked((saving) => ({
    ...saving,
    put: saving.put.slice(0, 1000),
  })),
  'drops only the first 1,000 rows': asked((saving) => ({
    ...saving,
    drop: saving.drop.slice(0, 1000),
  })),
  'leaves the parts that a new row no longer has': asked(async (saving, store) => {
    const { tables } = await store.read()
    const put = saving.put.map((one) => ({
      ...one,
      row: { ...tables.get(one.table)?.get(one.key), ...one.row },
    }))
    return { ...saving, put }
  }),
  'looks at the IDs before it looks at the number of saves': (store) => ({
    ...store,
    save: async (saving) => {
      const ids = new Set((await store.read()).entries.map(({ id }) => id))
      if (saving.entries.some(({ id }) => ids.has(id))) throw new Error('there already')
      return store.save(saving)
    },
  }),
  'saves only the rows of the one that wins, if two overlap': overlapping(async (store, one) => [
    await store.save({ ...one, entries: [] }),
    false,
  ]),
  'saves only the entries of the one that wins': overlapping(async (store, one) => [
    await store.save({ ...one, put: [], drop: [] }),
    false,
  ]),
  'tells the wrong one of two that it was saved': overlapping(async (store, one) => [
    !(await store.save(one)),
    true,
  ]),
  'also saves the entries of the one that loses': overlapping(async (store, one, other) => [
    await store.save({ ...one, entries: [...one.entries, ...other.entries] }),
    false,
  ]),
  'also puts the rows of the one that loses': overlapping(async (store, one, other) => [
    await store.save({ ...one, put: [...one.put, ...other.put] }),
    false,
  ]),
  'reads the entries and the rows at two moments': (store) => ({
    ...store,
    read: async () => {
      const { saves, entries } = await store.read()
      for (let turn = 0; turn < 5; turn++) await Promise.resolve()
      return { saves, entries, tables: (await store.read()).tables }
    },
  }),
}

/** The cases that a store fails */
const failedBy = async (fault: Fault): Promise<string[]> => {
  const failed: string[] = []
  for (const [name, run] of cases) {
    const make = async (): Promise<Bench> => {
      const bench = memoryBench()
      const store = fault(await bench.open())
      const open = async () => {
        await bench.open()
        return store
      }
      return { ...bench, open }
    }
    await run(make).catch(() => failed.push(name))
  }
  return failed
}

describe('a store', () => {
  test('that only hands on what it is asked passes every case', async () => {
    expect(await failedBy(asked((saving) => saving))).toEqual([])
    const fair = overlapping(async (store, one, other) => [
      await store.save(one),
      await store.save(other),
    ])
    expect(await failedBy(fair)).toEqual([])
  })

  test.each(Object.entries(FAULTS))('that %s is noticed', async (_, fault) => {
    expect(await failedBy(fault)).not.toEqual([])
  })
})
