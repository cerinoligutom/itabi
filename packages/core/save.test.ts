import { isDeepStrictEqual } from 'node:util'

import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { addUp, type Part } from './balances.ts'
import { day } from './day.ts'
import { readEntry } from './entry.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'
import { merge } from './merge.ts'
import type { Money } from './money.ts'
import { saveEntries, type Arrival, type Saving, type Store, type Stored } from './save.ts'
import { fillTables, tableOf, type Row } from './tables.ts'
import { arrivals, histories } from './testing/histories.ts'
import { features, groups } from './testing/made-feature.ts'
import { madeUpId, madeUpText as write } from './testing/made-up.ts'
import { memoryBench } from './testing/memory-store.ts'
import { textOf } from './testing/store-cases.ts'

const book = { id: madeUpId('book') as BookId, features, tables: [groups] }

const id = (name: string) => madeUpId(name) as EntryId
const phone = madeUpId('phone') as DeviceId
const money = (minor: number) => ({ currency: id('peso'), minor })
const arrival = (name: string, text: string, device = phone): Arrival => ({
  ...{ id: id(name), text, device },
})
const spend = (at: number, parts: object = {}) =>
  write('expense', { account: id('cash'), amount: money(5), day: '2027-01-11', ...parts }, at)
const correct = (of: string, set: object, at: number) =>
  write('correct', { of: id(of), set, was: {} }, at)
const BASE = [
  arrival('peso', write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, 1)),
  arrival('cash', write('account', { balance: money(900), name: 'Cash', type: 'hand' }, 2)),
  arrival('cakes', write('made/group', { for: 'spending', name: 'Cakes' }, 3)),
  arrival('A', spend(10, { category: id('cakes') })),
]

/** What a store has to hold, worked out at once and without one */
const wanted = (entries: readonly Arrival[], { tables } = book) => {
  const readings = new Map(entries.map((one) => [one.id, readEntry(one.text, features)]))
  const labels = new Map(entries.map((one) => [one.id, one.device]))
  return { entries, tables: fillTables(merge(readings, book.id, features), labels, tables) }
}
const held = async (store: Store, { saves } = { saves: 0 }) =>
  textOf({ ...(await store.read()), saves })
/** A store that notes what it gave back, and what it is asked to save */
const noting = (store: Store) => {
  const reads: Stored[] = []
  const savings: Saving[] = []
  const read: Store['read'] = async () => {
    const all = await store.read()
    // Keep a copy in case the save changes a row before comparing it
    reads.push(structuredClone(all))
    return all
  }
  const save: Store['save'] = async (saving) => {
    savings.push(structuredClone(saving))
    return store.save(saving)
  }
  return { reads, savings, store: { read, save } }
}
const open = async (entries: readonly Arrival[] = BASE) => {
  const bench = memoryBench()
  const noted = noting(await bench.open())
  if (entries.length) await saveEntries(noted.store, book, entries)
  noted.savings.length = 0
  return { ...noted, bench }
}
const same = (entries: readonly Arrival[], tables = book) =>
  textOf({ saves: 0, ...wanted(entries, tables) })

describe('a save', () => {
  test('has the entries and the totals in one step, or nothing, wherever the app closes', async () => {
    const body = { account: id('cash'), amount: money(800), before: id('cash'), gap: 'other' }
    const more = [
      arrival('B', spend(11)),
      arrival('C', write('count', { ...body, knew: [id('A')] }, 12)),
      arrival('gone', write('remove', { of: id('cakes'), saw: [id('cakes')] }, 13)),
    ]
    // Without the table of the feature, so that there are rows to drop as well
    const less = { ...book, tables: [] }
    const { store, savings } = await open()
    await saveEntries(store, less, more)
    const { entries, put, drop } = savings[0]!
    expect([entries.length, drop.length]).toEqual([3, 1])
    expect(new Set(put.map(({ table }) => table))).toEqual(
      new Set(['balances', 'counts', 'entries', 'moves']),
    )
    const writes = entries.length + put.length + drop.length

    const [before, after] = [same(BASE), same([...BASE, ...more], less)]
    const found: string[] = []
    // The last two are the one that ends it all, and the answer that gets lost after it
    for (let at = 0; at < writes + 2; at++) {
      const { bench, store: cut } = await open()
      bench.closeAfter(at)
      await expect(saveEntries(cut, less, more)).rejects.toThrow('the app was closed')
      const again = await bench.open()
      found.push(await held(again))
      await saveEntries(again, less, more)
      expect(await held(again)).toBe(after)
      expect((await again.read()).saves).toBe(2)
    }
    expect(found).toEqual([...Array<string>(writes + 1).fill(before), after])
  })

  test('writes only the rows that differ', async () => {
    const { store, savings } = await open()
    const placesOf = ({ put }: Saving) => put.map(({ table, key }) => `${table} ${key}`)
    await saveEntries(store, book, [arrival('B', spend(11))])
    await saveEntries(store, book, [arrival('fix', correct('A', { note: 'two slices' }, 12))])
    await saveEntries(store, book, [arrival('name', correct('cakes', { name: 'Tea' }, 13))])
    const [move, B, A] = [`moves ${id('cash')} ${id('B')}`, `entries ${id('B')}`, id('A')]
    expect(savings.map(placesOf)).toEqual([
      [B, move],
      [`entries ${A}`],
      [`made/groups ${id('cakes')}`],
    ])
    expect(savings.map(({ after, drop }) => [after, drop])).toEqual([
      [1, []],
      [2, []],
      [3, []],
    ])
  })

  test('of an entry that is there already changes nothing, nor does one that comes twice', async () => {
    const { store, savings } = await open()
    await saveEntries(store, book, BASE)
    await saveEntries(store, book, [BASE[2]!, BASE[0]!, BASE[2]!])
    expect(savings).toEqual([])
    const B = arrival('B', spend(11))
    await saveEntries(store, book, [B, BASE[1]!, B])
    expect(savings.map(({ entries }) => entries)).toEqual([[B]])
  })

  test('refuses another entry with an ID that is taken, and says nothing of what is in it', async () => {
    const { store, savings } = await open()
    const taken = new RangeError('another entry has the same ID')
    const [B, other] = [arrival('B', spend(11)), madeUpId('other') as DeviceId]
    for (const more of [
      [B, arrival('A', spend(10))],
      [B, { ...BASE[3]!, device: other }],
      [B, arrival('B', spend(12))],
    ]) {
      await expect(saveEntries(store, book, more)).rejects.toThrow(taken)
    }
    expect(savings).toEqual([])
  })

  test('keeps a text letter for letter, also one that cannot be read', async () => {
    const odd = ['', '{"form":2, "a":1.50}', 'a\0b', ' ñ 🍰', '\uFEFF{}', spend(-20)]
    const texts = odd.map((text, at) => arrival(`odd ${at}`, text))
    const { store } = await open([...BASE, ...texts])
    expect((await store.read()).entries).toEqual([...BASE, ...texts])
    // Half a character would come back as something else
    const half = '🍰'.slice(0, 1)
    const cannot = new RangeError('an entry that cannot be stored')
    for (const one of [
      arrival('half', `{"a":"${half}"}`),
      { ...BASE[0]!, id: half as EntryId },
      arrival('half', '{}', half as DeviceId),
    ]) {
      await expect(saveEntries(store, book, [one])).rejects.toThrow(cannot)
    }
    expect(await held(store)).toBe(same([...BASE, ...texts]))
  })

  test('at the same time as another loses neither of them, nor what they add up to', async () => {
    const { store, savings } = await open()
    const more = ['B', 'C', 'D'].map((name, at) => arrival(name, spend(11 + at)))
    await Promise.all(more.map((one) => saveEntries(store, book, [one])))
    expect(await held(store)).toBe(same([...BASE, ...more]))
    // Each try starts from what the one before it left
    expect(savings.map(({ after }) => after)).toEqual([1, 1, 1, 2, 2, 3])
  })

  test('has what it was given at first, also if the list changes while the store is reading', async () => {
    const { store } = await open()
    const B = arrival('B', spend(11))
    const waiting = [{ ...B }]
    const saving = saveEntries(store, book, waiting)
    Object.assign(waiting[0]!, { text: '{}' })
    waiting.length = 0
    await saving
    expect(await held(store)).toBe(same([...BASE, B]))
  })

  test.each([
    ['that never arrived', undefined],
    ['that cannot be right', spend(11, { amount: money(-1) })],
    ['that cannot be read', '{"a":'],
  ])('leaves an expense in the balance that was taken out for one %s', async (_, text) => {
    const double = (of: string, stays: string, at: number) =>
      write('remove', { of: id(of), saw: [id(of)], stays: id(stays) }, at)
    const { store } = await open([...BASE, ...(text ? [arrival('gone', text)] : [])])
    await saveEntries(store, book, [
      arrival('B', spend(12, { amount: money(20) })),
      arrival('C', spend(13, { amount: money(300) })),
      arrival('x', double('gone', 'B', 20)),
      arrival('y', double('C', 'gone', 21)),
    ])
    const { tables } = await store.read()
    const own = [...tables.get('moves')!.values()] as (Row & Part)[]
    expect(own.map(({ entry }) => entry)).toEqual([id('A'), id('B'), id('C')])
    const { counted } = tables.get('balances')!.get(id('cash')) as { counted: Money }
    // 900 less 5, 20 and 300
    expect(addUp(counted, own, day('2027-01-31')).amount).toEqual(money(575))
  })

  test('without an entry brings the tables up to date, and drops one that no longer comes', async () => {
    const { store, savings } = await open()
    await saveEntries(store, book, [])
    expect(savings).toEqual([])
    await saveEntries(store, { ...book, tables: [] }, [])
    const place = { table: 'made/groups', key: id('cakes') }
    expect(savings.pop()).toEqual({ after: 1, entries: [], put: [], drop: [place] })
    await saveEntries(store, book, [])
    const row = { name: 'Cakes' }
    expect(savings.pop()).toEqual({ after: 2, entries: [], put: [{ ...place, row }], drop: [] })
  })

  test('compares rows by what they hold, also in the lists in them', async () => {
    const rowsOf = (row: Row) => ({
      ...book,
      tables: [tableOf('made/rows', () => new Map([['one', row]]))],
    })
    const { store, savings } = await open([])
    const row: Row = { a: [1, { b: 2, c: null }], d: {} }
    await saveEntries(store, rowsOf(row), [])
    // A store may give the parts back in another order
    await saveEntries(store, rowsOf({ d: {}, a: [1, { c: null, b: 2 }] }), [])
    expect(savings).toHaveLength(1)
    const others: Row[] = [
      { a: [1, { b: 2, c: null }, 3], d: {} },
      { a: [1, { b: 2, c: null }], d: [] },
      { a: [1, { b: 2, c: null }], e: {} },
      { a: [1, { b: 2, c: {} }], d: {} },
      { a: [1, { b: '2', c: null }], d: {} },
      { a: [{ b: 2, c: null }, 1], d: {} },
      { a: [1, { b: 2, c: null }] },
      { a: [1, { b: 2, c: null }], ...JSON.parse('{"__proto__":{}}') },
    ]
    for (const other of others) {
      savings.length = 0
      // There and back, because either of them can be the one with more in it
      await saveEntries(store, rowsOf(other), [])
      await saveEntries(store, rowsOf(row), [])
      expect(savings.map(({ put }) => put.map((one) => one.row))).toEqual([[other], [row]])
    }
  })
})

test('the device in the label is kept, and a broken entry of a phone does not break its row', async () => {
  const blue = madeUpId('blue') as DeviceId
  /** What the blue phone wrote as its first, second and third entry */
  const byBlue = (name: string, number: number, what: string, body: object, by: string = blue) => {
    const at = 1_799_582_500_000 + number * 1000
    const written = { at, clock: at, number, offset: 480, tick: 0, zone: 'Made/Up' }
    const all = { account: id('cash'), amount: money(number), ...body }
    return arrival(name, write(what, all, 0, { by, written }), blue)
  }
  const day = '2027-01-10'
  const more = [
    byBlue('B', 1, 'expense', { day }),
    // Its text names no device
    byBlue('wrong', 2, 'expense', { day }, 'nobody'),
    byBlue('C', 3, 'count', { before: id('cash'), gap: 'other', knew: [] }),
  ]
  const isIn = async (entries: Arrival[]) => {
    const { store, bench } = await open()
    for (const one of entries) await saveEntries(store, book, [one])
    const again = await bench.open()
    expect(await held(again)).toBe(same([...BASE, ...entries]))
    return (await again.read()).tables.get('moves')!.get(`${id('cash')} ${id('B')}`)!.isIn
  }
  expect(await isIn(more)).toBe(true)
  expect(await isIn(more.toReversed())).toBe(true)
  // With the label of another phone there is a gap, and the app asks
  expect(await isIn(more.with(1, { ...more[1]!, device: phone }))).toBeUndefined()
})

// GitHub's computers took more than six times as long as a Mac for these, and that differs from run to run
const SLOW = { timeout: 60_000 }

describe('made-up histories', () => {
  const asArrivals = (texts: [EntryId, string][]) =>
    texts.map(([one, text]): Arrival => ({ id: one, text, device: JSON.parse(text).by }))

  test(
    'the tables come out the same one entry at a time, and each time only what differs is written',
    SLOW,
    async () => {
      const seen = { put: 0, drop: 0, kept: 0 }
      await fc.assert(
        fc.asyncProperty(histories('made/group'), async (texts) => {
          const { store, reads, savings } = await open([])
          const all = asArrivals(texts)
          for (const [at, one] of all.entries()) {
            await saveEntries(store, book, [{ ...one }])
            // What it read before it saved, while a missing row has not yet been put right
            const snapshot = reads.at(-1)!
            expect(textOf(snapshot)).toBe(textOf({ saves: at, ...wanted(all.slice(0, at)) }))
            const before = snapshot.tables
            const { entries, put, drop } = savings.at(-1)!
            expect([savings.length, entries]).toEqual([at + 1, [one]])
            const isThere = ({ table, key }: Saving['drop'][number]) =>
              !!before.get(table)?.has(key)
            const isOld = ({ table, key, row }: Saving['put'][number]) =>
              isDeepStrictEqual(before.get(table)?.get(key), row)
            expect(put.filter(isOld)).toEqual([])
            expect(drop.every(isThere)).toBe(true)
            seen.put += put.length
            seen.drop += drop.length
            const changed = put.filter(isThere).length + drop.length
            seen.kept += [...before.values()].reduce((sum, { size }) => sum + size, -changed)
          }
          const text = same(all)
          expect(await held(store)).toBe(text)
          const { store: once } = await open(all)
          expect(await held(once)).toBe(text)
        }),
        { numRuns: 15 },
      )
      expect(Math.min(seen.put, seen.drop, seen.kept)).toBeGreaterThan(5)
    },
  )

  test('any order of arrival gives the same tables, in pieces of any size', SLOW, async () => {
    const pieces = fc.array(fc.integer({ min: 1, max: 30 }), { minLength: 3, maxLength: 8 })
    await fc.assert(
      fc.asyncProperty(arrivals('made/group'), pieces, async ([texts, mixed], sizes) => {
        const [all, other] = [asArrivals(texts), asArrivals(mixed)]
        const { store } = await open([])
        let from = 0
        for (const size of [...sizes, all.length]) {
          // Each piece also has some of the one before it
          await saveEntries(store, book, other.slice(Math.max(from - 2, 0), from + size))
          from += size
        }
        expect(await held(store)).toBe(same(all))
      }),
      { numRuns: 100 },
    )
  })
})
