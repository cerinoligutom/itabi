import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { fillTables, merge, readEntry } from '../../../core/index.ts'
import type { BookId, EntryId, Table } from '../../../core/index.ts'
import { arrivals, histories } from '../../../core/testing/histories.ts'
import { madeUpId, madeUpText as write } from '../../../core/testing/made-up.ts'
import { categories } from '../feature.ts'
import { placesIn } from '../tables.ts'

type Texts = readonly (readonly [id: EntryId, text: string])[]
const KIND = 'categories/category'
const BOOK = madeUpId('book') as BookId
const id = (name: string) => madeUpId(name) as EntryId
const nameOf = (one: unknown) =>
  typeof one === 'string' ? Buffer.from(one, 'hex').toString().replaceAll('\0', '') : undefined

const journalOf = (texts: Texts, kinds: object = categories.kinds) => {
  const known = kinds as typeof categories.kinds
  return merge(new Map(texts.map(([one, text]) => [one, readEntry(text, known)])), BOOK, known)
}
const fill = (texts: Texts, kinds?: object, tables: readonly Table[] = categories.tables) =>
  Array.from(fillTables(journalOf(texts, kinds), new Map(), tables), ([name, rows]) => ({
    name,
    rows: [...rows],
  }))

const money = { currency: id('peso'), minor: 5 }
const on = { account: id('cash'), amount: money, day: '2027-01-11' }
const BASE: Texts = [
  [id('peso'), write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, 1)],
  [id('cash'), write('account', { balance: money, name: 'Cash', type: 'hand' }, 2)],
  [id('bank'), write('account', { balance: money, name: 'Bank', type: 'debit' }, 3)],
]
let at = 0
/** Each call is later than the one before */
const add = (parent?: string, purpose = 'spending') =>
  write(KIND, { for: purpose, name: 'x', ...(parent && { parent: id(parent) }) }, ++at + 9)
const nest = (of: string, parent: string | null) =>
  write('correct', { of: id(of), set: { parent: parent && id(parent) }, was: {} }, ++at + 9)
const remove = (of: string) => write('remove', { of: id(of), saw: [id(of)] }, ++at + 9)
const putback = (of: string) => write('putback', { of: id(of) }, ++at + 9)
const spend = (category: string, kind = 'expense') =>
  write(kind, { ...on, category: id(category) }, ++at + 9)
const move = (category?: string) => {
  const fee = { amount: money, ...(category && { category: id(category) }) }
  const sides = { from: id('cash'), to: id('bank') }
  return write('transfer', { amount: money, day: on.day, ...sides, fee }, ++at + 9)
}

const open = (more: Record<string, string>) => {
  const texts = [...BASE, ...Object.entries(more).map(([name, one]) => [id(name), one] as const)]
  const tables = new Map(fill(texts).map(({ name, rows }) => [name, rows]))
  const named = (table: string, part: string) =>
    Object.fromEntries(tables.get(table)!.map(([one, row]) => [nameOf(one), nameOf(row[part])]))
  return {
    /** Where each category sits, also below one that was taken out */
    places: Object.fromEntries(
      Array.from(placesIn(journalOf(texts)), ([one, { above }]) => [
        nameOf(one),
        nameOf(above?.id),
      ]),
    ),
    parents: named('categories/tree', 'parent'),
    counts: named('categories/entries', 'category'),
    row: (name: string) => tables.get('categories/tree')!.find(([one]) => one === id(name))?.[1],
  }
}
const five = () => ({ a: add(), b: add('a'), c: add('b'), d: add('c'), e: add('d') })

describe('categories are put into each other', () => {
  test('as they were added, and as their parent was corrected', () => {
    const { places } = open({ a: add(), b: add('a'), c: add('a'), x: nest('c', 'b') })
    expect(places).toEqual({ a: undefined, b: 'a', c: 'b' })
  })

  test('at the top if the parent is emptied or leads nowhere', () => {
    const more = { a: add(), b: add('a'), c: add('a'), d: add('cash'), e: add('gone') }
    const { places } = open({ ...more, x: nest('b', null), y: nest('c', 'cash') })
    expect(places).toEqual({ a: undefined, b: undefined, c: undefined, d: undefined, e: undefined })
  })

  test.each([
    ['into itself', 'a', 'a'],
    ['below itself', 'a', 'b'],
    ['far below itself', 'a', 'c'],
  ])('and never %s', (_, of, parent) => {
    const tree = { a: add(), b: add('a'), c: add('b') }
    expect(open({ ...tree, x: nest(of, parent) }).places).toEqual(open(tree).places)
  })

  test('of two moves that make a loop together, only the first one in the order counts', () => {
    const tree = { a: add(), b: add() }
    const one = nest('a', 'b')
    const other = nest('b', 'a')
    for (const more of [
      { x: one, y: other },
      { y: other, x: one },
    ]) {
      expect(open({ ...tree, ...more }).places).toEqual({ a: 'b', b: undefined })
    }
  })

  test('on five levels at most, with all that is below the one that moves', () => {
    expect(open(five()).places.e).toBe('d')
    expect(open({ ...five(), f: add('e') }).places.f).toBeUndefined()
    const pair = { ...five(), f: add(), g: add('f') }
    expect(open({ ...pair, x: nest('f', 'c') }).places.f).toBe('c')
    expect(open({ ...pair, x: nest('f', 'd') }).places.f).toBeUndefined()
    // The deepest one below it decides, whichever was added first
    const wide = { ...five(), f: add(), g: add('f'), h: add('f'), i: add('g') }
    expect(open({ ...wide, x: nest('f', 'c') }).places.f).toBeUndefined()
    expect(open({ ...wide, x: nest('f', 'b') }).places.f).toBe('b')
  })

  test('where it was before, if a step is skipped, and a later one goes on from there', () => {
    const { places } = open({ ...five(), f: add('a'), x: nest('f', 'e'), y: nest('f', 'd') })
    expect(places.f).toBe('d')
  })

  test('with room again for what it held, once something has moved away', () => {
    // Without the three below it, b takes up one level and fits under the fourth of another row
    const row = { k: add(), l: add('k'), m: add('l'), n: add('m') }
    const more = { ...five(), ...row, x: nest('c', null), y: nest('b', 'n') }
    expect(open(more).places).toMatchObject({ b: 'n', c: undefined })
    // And so does a, which had them two levels further down
    const deep = { ...five(), ...row, x: nest('c', null), y: nest('a', 'm') }
    expect(open(deep).places).toMatchObject({ a: 'm', b: 'a' })
  })

  test('by the levels at that moment, so a step that is skipped is never made up for', () => {
    const more = { ...five(), f: add(), x: nest('f', 'e'), y: nest('c', null) }
    expect(open(more).places).toMatchObject({ c: undefined, f: undefined })
    expect(open({ ...more, z: nest('f', 'e') }).places.f).toBe('e')
  })

  test.each([
    ['spending', 'spending', 'a'],
    ['spending', 'income', undefined],
    ['saving', 'saving', 'a'],
    ['saving', 'giving', undefined],
    ['spending', 'saving', undefined],
    ['saving', 'spending', undefined],
  ])('by what they are for, as it is written: under %s, one for %s', (above, own, parent) => {
    expect(open({ a: add(undefined, above), b: add('a', own) }).places.b).toBe(parent)
    const moved = { a: add(undefined, above), b: add(undefined, own), x: nest('b', 'a') }
    expect(open(moved).places.b).toBe(parent)
  })

  test('where they were, if something else of them is corrected', () => {
    const name = write('correct', { of: id('b'), set: { name: 'Pies' }, was: {} }, ++at + 99)
    expect(open({ a: add(), b: add('a'), x: name }).places.b).toBe('a')
  })

  test('without a move that was taken out', () => {
    const more = { a: add(), b: add(), c: add('a'), x: nest('c', 'b'), y: remove('x') }
    expect(open(more).places.c).toBe('a')
    expect(open({ ...more, z: putback('x') }).places.c).toBe('b')
  })
})

describe('a category that was taken out', () => {
  test('keeps its place, so it still takes up a level and still cannot be in a loop', () => {
    const { places } = open({ ...five(), out: remove('b'), f: add('e'), x: nest('b', 'c') })
    expect(places).toEqual({ a: undefined, b: 'a', c: 'b', d: 'c', e: 'd', f: undefined })
  })

  test('hands what sits in it to the nearest one above that is there', () => {
    const tree = { ...five(), A: spend('c'), B: spend('e'), out: remove('b'), gone: remove('c') }
    const { counts, parents, places, row } = open(tree)
    expect([row('a')?.isThere, row('b')?.isThere]).toEqual([true, false])
    expect(counts).toEqual({ A: 'a', B: 'e' })
    expect([places.d, parents.d, parents.e]).toEqual(['c', 'a', 'd'])
    expect(open({ ...tree, back: putback('b') }).counts.A).toBe('b')
  })

  test('hands it to none if nothing above is there', () => {
    const { counts, parents } = open({ ...five(), A: spend('b'), x: remove('b'), y: remove('a') })
    expect(counts).toEqual({})
    expect(parents.c).toBeUndefined()
  })
})

describe('an entry counts', () => {
  const both = { out: add(), in: add(undefined, 'income'), odd: add(undefined, 'saving') }

  test.each([
    ['an expense', () => spend('out')],
    ['the fee of a transfer', () => move('out')],
  ])('only while it is there: %s that was taken out, and put back', (_, make) => {
    const more = { ...both, A: make(), x: remove('A') }
    expect(open(more).counts).toEqual({})
    expect(open({ ...more, y: putback('A') }).counts).toEqual({ A: 'out' })
  })

  test.each([
    ['an expense', () => spend('out'), false],
    ['the fee of a transfer', () => move('out'), true],
  ])('only while it is in the sums: %s in another currency, and put right', (_, make, fee) => {
    const pay = (currency: string) => {
      const amount = { currency: id(currency), minor: 7 }
      const set = { amount, ...(fee && { fee: { amount, category: id('out') } }) }
      return write('correct', { of: id('A'), set, was: {} }, ++at + 9)
    }
    const yen = write('currency', { code: 'JPY', decimals: 0, symbol: '¥' }, 4)
    const more = { ...both, yen, A: make(), x: pay('yen') }
    expect(open(more).counts).toEqual({})
    expect(open({ ...more, y: pay('peso') }).counts).toEqual({ A: 'out' })
  })

  test('only in a category that is for its kind, and a fee is for spending', () => {
    const { counts } = open({
      ...both,
      ...{ A: spend('out'), B: spend('in'), C: spend('odd') },
      ...{ D: spend('out', 'income'), E: spend('in', 'income'), F: spend('odd', 'income') },
      ...{ G: move('out'), H: move('in'), I: move('odd'), J: move() },
    })
    expect(counts).toEqual({ A: 'out', E: 'in', G: 'out' })
  })

  test('where it was moved to, and in none if that leads nowhere', () => {
    const sort = (of: string, category: string | null) =>
      write(
        'correct',
        { of: id(of), set: { category: category && id(category) }, was: {} },
        ++at + 9,
      )
    const more = { ...both, other: add(), A: spend('out'), B: spend('out'), C: spend('out') }
    const moved = { x: sort('A', 'other'), y: sort('B', null), z: sort('C', 'cash') }
    expect(open({ ...more, ...moved }).counts).toEqual({ A: 'other' })
  })
})

test('a row of a category has what holds now, without a word that is not known', () => {
  const set = { colour: 'red', icon: null, name: 'Pies' }
  const body = { colour: 'blue', for: 'saving', icon: { emoji: '🍰' }, name: 'Cakes' }
  const cakes = write(KIND, body, 20)
  const { row } = open({ cakes, x: write('correct', { of: id('cakes'), set, was: {} }, 21) })
  const { by, written } = JSON.parse(cakes)
  expect(row('cakes')).toStrictEqual({ colour: 'red', name: 'Pies', isThere: true, by, written })
})

// GitHub's computers took about five times as long as a Mac for the slow ones, and that differs from run to run
const SLOW = { timeout: 60_000 }

describe('in made-up histories', () => {
  test(
    'no category is below itself, on a sixth level or under one with another `for`',
    SLOW,
    async () => {
      const seen = new Set<number>()
      await fc.assert(
        fc.property(histories(KIND), (texts) => {
          for (const place of placesIn(journalOf(texts)).values()) {
            let level = 1
            for (let one = place.above; one; one = one.above) {
              expect(one.for).toBe(place.for)
              expect(++level).toBeLessThan(6)
            }
            seen.add(level)
          }
        }),
        { numRuns: 300 },
      )
      expect(seen).toEqual(new Set([1, 2, 3, 4, 5]))
    },
  )

  test('without the tables of this feature, those of the core stay the same', async () => {
    let own = 0
    await fc.assert(
      fc.property(histories(KIND), (texts) => {
        const journal = journalOf(texts)
        const all = [...fillTables(journal, new Map(), categories.tables)]
        const core = [...fillTables(journal, new Map(), [])]
        expect(core).toStrictEqual(all.slice(0, -2))
        own += all.at(-1)![1].size
      }),
      { numRuns: 200 },
    )
    expect(own).toBeGreaterThan(50)
  })

  test('each entry with a category is one that is there and in the sums', async () => {
    const seen = { out: 0, apart: 0 }
    await fc.assert(
      fc.property(histories(KIND), (texts) => {
        const journal = journalOf(texts)
        const tables = fillTables(journal, new Map(), categories.tables)
        const where = tables.get('categories/entries')!
        for (const [one, { isThere, isApart }] of tables.get('entries')!) {
          if (where.has(one)) expect([isThere, isApart]).toEqual([true, false])
          if (!isThere) seen.out++
          if (isApart) seen.apart++
        }
      }),
      { numRuns: 200 },
    )
    expect(Math.min(seen.out, seen.apart)).toBeGreaterThan(50)
  })

  test(
    'any order of arrival gives the same, and each row is equal to its stored copy',
    SLOW,
    async () => {
      await fc.assert(
        fc.property(arrivals(KIND), ([texts, mixed]) => {
          const all = fill(texts)
          expect(fill(mixed)).toStrictEqual(all)
          expect(JSON.parse(JSON.stringify(all))).toStrictEqual(all)
        }),
        { numRuns: 200 },
      )
    },
  )
})
