import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'

import { addUp, balancesOn, type Part } from './balances.ts'
import { day as realDay } from './day.ts'
import { readEntry } from './entry.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'
import { merge, type Journal } from './merge.ts'
import type { Money } from './money.ts'
import { entryOf, kind, oneOf } from './shapes.ts'
import { fillTables, tableOf, type Row, type Table } from './tables.ts'
import { arrivals, histories } from './testing/histories.ts'
import { madeUpId, madeUpText as write } from './testing/made-up.ts'
import { TEN } from './testing/ten.ts'

// A made-up feature with a table, whose name the core cannot know
const features = {
  'made/group': kind(
    z.object({
      for: oneOf('spending', 'income'),
      name: z.string(),
      parent: entryOf('category').optional(),
    }),
    ['name', 'parent'],
    'category',
  ),
}
const groups = tableOf<typeof features>('made/groups', ({ journal }) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, { now }] of journal.entries) {
    if (now.kind === 'made/group') rows.set(id, { name: now.body.name })
  }
  return rows
})

type Texts = readonly (readonly [id: EntryId, text: string])[]
const BOOK = madeUpId('book') as BookId
const NONE = new Map<EntryId, DeviceId>()
const id = (name: string) => madeUpId(name) as EntryId
const money = (minor: number, currency = 'peso') => ({ currency: id(currency), minor })

const journalOf = (texts: Texts, kinds: object = features) => {
  const known = kinds as typeof features
  return merge(new Map(texts.map(([one, text]) => [one, readEntry(text, known)])), BOOK, known)
}
const fill = (texts: Texts, kinds: object = features, brought: Table[] = [groups]) =>
  fillTables(journalOf(texts, kinds), NONE, brought)
/** With everything in its order, because a Map is also equal to one in another order */
const listOf = (tables: ReturnType<typeof fillTables>) =>
  Array.from(tables, ([name, rows]) => [name, [...rows]] as const)

const BASE: Texts = [
  [id('peso'), write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, 1)],
  [id('yen'), write('currency', { code: 'JPY', decimals: 0, symbol: '¥' }, 2)],
  [id('cash'), write('account', { balance: money(900), name: 'Cash', type: 'hand' }, 3)],
  [id('coins'), write('account', { balance: money(9, 'yen'), name: 'Coins', type: 'box' }, 4)],
  [id('cakes'), write('made/group', { for: 'spending', name: 'Cakes' }, 5)],
]
const open = (more: Record<string, string>) => {
  const tables = fill([...BASE, ...Object.entries(more).map(([at, one]) => [id(at), one] as const)])
  return (table: string, ...key: string[]) => tables.get(table)!.get(key.map(id).join(' '))
}
const spend = (at: number, parts: object = {}) =>
  write('expense', { account: id('cash'), amount: money(5), day: '2027-01-11', ...parts }, at)
const correct = (of: string, set: object, at: number) =>
  write('correct', { of: id(of), set, was: {} }, at)
const remove = (of: string, at: number) => write('remove', { of: id(of), saw: [id(of)] }, at)

test('the ten entries of the decision record fill every table of the core', () => {
  const texts = Object.values(TEN).map((one) => [one.id as EntryId, one.text] as const)
  const { peso, cash, wallet, snack, move, count } = TEN
  const php = (minor: number) => ({ currency: peso.id, minor })
  const frame = (text: string, isThere = true) => {
    const { by, written } = JSON.parse(text)
    return { by, written, isThere }
  }
  const on = { day: '2027-01-11', isIn: true }
  const snackMove = { clock: 1799642100000, setter: snack.id }
  const moved = { ...on, entry: move.id, setter: move.id, clock: 1799646600000 }
  const first = { code: 'PHP', decimals: 2, symbol: '₱', isInSight: true }
  const tables = fill(texts.slice(0, 9), {}, [])
  expect(listOf(tables)).toStrictEqual([
    [
      'accounts',
      [
        [
          cash.id,
          {
            ...{ balance: php(325000), name: 'Cash', type: 'hand', isInSight: true },
            ...frame(cash.text),
          },
        ],
        [
          wallet.id,
          {
            ...{ balance: php(418000), name: 'E-wallet', type: 'debit', isInSight: true },
            ...frame(wallet.text),
          },
        ],
      ],
    ],
    [
      'balances',
      [
        [cash.id, { counted: php(390000), last: count.id }],
        [wallet.id, { counted: php(418000), last: wallet.id }],
      ],
    ],
    [
      'counts',
      [
        [
          count.id,
          {
            ...{ account: cash.id, amount: php(390000), before: cash.id, gap: 'everyday' },
            ...{ unexplained: php(-9400), ...frame(count.text) },
          },
        ],
      ],
    ],
    ['currencies', [[peso.id, { ...first, ...frame(peso.text) }]]],
    [
      'entries',
      [
        [
          snack.id,
          {
            ...{ kind: 'expense', account: cash.id, amount: php(25600), day: '2027-01-11' },
            ...{ name: 'Piñata "Café"', note: 'Two slices\nfor the team', isApart: false },
            ...frame(snack.text),
          },
        ],
        [
          move.id,
          {
            ...{ kind: 'transfer', from: wallet.id, to: cash.id, amount: php(100000) },
            ...{ day: '2027-01-11', fee: { amount: php(1500) }, isApart: false },
            ...frame(move.text),
          },
        ],
      ],
    ],
    [
      'moves',
      [
        [
          `${cash.id} ${snack.id}`,
          { account: cash.id, entry: snack.id, amount: php(-25600), ...on, ...snackMove },
        ],
        [`${cash.id} ${move.id}`, { account: cash.id, amount: php(100000), ...moved }],
        [
          `${wallet.id} ${move.id}`,
          { account: wallet.id, amount: php(-101500), ...moved, isIn: false },
        ],
      ],
    ],
    ['settings', [['main', { currency: peso.id }]]],
  ])

  // The tenth takes the expense out, so it is in no balance any more, and nothing explains what is gone
  const after = fill(texts, {}, [])
  expect(after.get('entries')!.get(snack.id)).toMatchObject({ isThere: false })
  expect(after.get('moves')!.has(`${cash.id} ${snack.id}`)).toBe(false)
  expect(after.get('counts')!.get(count.id)).toMatchObject({ unexplained: php(-35000) })
})

describe('a row', () => {
  test('of an account or a currency stays after it was taken out, and says whether it is in sight', () => {
    const states = (more: Record<string, string>) => {
      const row = open({ out: remove('coins', 20), gone: remove('yen', 21), ...more })
      const some = [row('accounts', 'coins'), row('currencies', 'yen'), row('balances', 'coins')]
      return some.map((one) => one && [one.isThere, one.isInSight])
    }
    expect(states({})).toEqual([[false, false], [false, false], undefined])
    const used = { account: id('coins'), amount: money(1, 'yen') }
    expect(states({ A: spend(10, used) })).toMatchObject([
      [false, true],
      [false, true],
      [undefined, undefined],
    ])
  })

  test('leaves out what is empty or not known, so it is equal to its stored copy', () => {
    const row = open({ A: spend(10, { note: 'x' }), fix: correct('A', { note: null }, 11) })
    expect(row('accounts', 'coins')).not.toHaveProperty('type')
    expect(row('entries', 'A')).not.toHaveProperty('note')
  })

  test('of an entry has what holds now, and no category, because the core does not know what that is', () => {
    const sides = { amount: money(5), day: '2027-01-11', from: id('cash'), to: id('bank') }
    const row = open({
      bank: write('account', { balance: money(0), name: 'Bank', type: 'debit' }, 9),
      A: spend(10, { category: id('cakes') }),
      fix: correct('A', { amount: money(7), day: '2027-01-12' }, 11),
      B: write('transfer', { ...sides, fee: { amount: money(1), category: id('cakes') } }, 12),
    })
    expect(row('entries', 'A')).toMatchObject({ amount: money(7), day: '2027-01-12' })
    expect(row('entries', 'A')).not.toHaveProperty('category')
    expect(row('entries', 'B')).toHaveProperty('fee', { amount: money(1) })
    expect(row('moves', 'cash', 'A')).toMatchObject({ amount: money(-7), setter: id('fix') })
  })

  test('says what only goes wrong together, and no account has it then', () => {
    const row = open({ A: spend(10), B: spend(11, { amount: money(5, 'yen') }) })
    expect(row('entries', 'A')).toMatchObject({ isApart: false })
    expect(row('entries', 'B')).toMatchObject({ isApart: true })
    expect([row('moves', 'cash', 'A')?.amount, row('moves', 'cash', 'B')]).toEqual([
      money(-5),
      undefined,
    ])
  })

  test('of a move has no `isIn` while nobody has settled whether the last count has it', () => {
    const body = { account: id('cash'), amount: money(800), before: id('cash'), gap: 'other' }
    const count = (at: number, knew: string[]) =>
      write('count', { ...body, knew: knew.map(id) }, at, { by: madeUpId('other') })
    const day = '2027-01-10'
    expect(
      open({ A: spend(10, { day }), C: count(11, []) })('moves', 'cash', 'A'),
    ).not.toHaveProperty('isIn')
    const row = open({ A: spend(10, { day }), C: count(11, ['A']) })
    expect(row('moves', 'cash', 'A')).toMatchObject({ isIn: true })
    expect(row('balances', 'cash')).toEqual({ counted: money(800), last: id('C') })
    expect(row('counts', 'C')).toMatchObject({ unexplained: money(-95) })
  })
})

test('the labels say whose an entry is that names no device, and so what the last count has', () => {
  const blue = madeUpId('blue')
  const place = (number: number) => {
    const at = 1_799_582_500_000 + number * 1000
    return { at, clock: at, number, offset: 480, tick: 0, zone: 'Made/Up' }
  }
  const expense = { account: id('cash'), amount: money(5), day: '2027-01-10' }
  const count = { account: id('cash'), amount: money(800), before: id('cash'), gap: 'other' }
  const texts: Texts = [
    ...BASE,
    [id('A'), write('expense', expense, 0, { by: blue, written: place(1) })],
    [id('B'), write('expense', expense, 0, { by: 'nobody', written: place(2) })],
    [id('C'), write('count', { ...count, knew: [] }, 0, { by: blue, written: place(3) })],
  ]
  // Without the second one, there is a break between the expense and the count
  const isIn = (labels: Map<EntryId, DeviceId>) => {
    const moves = fillTables(journalOf(texts), labels, []).get('moves')!
    return moves.get(`${id('cash')} ${id('A')}`)!.isIn
  }
  expect(isIn(NONE)).toBeUndefined()
  expect(isIn(new Map([[id('B'), blue as DeviceId]]))).toBe(true)
})

describe('the main currency', () => {
  test.each([
    ['the first one that is there', 'peso', {}],
    ['the next one once the first was taken out', 'yen', { out: remove('peso', 10) }],
    ['what was set last', 'yen', { set: correct('book', { main: id('yen') }, 10) }],
    [
      'the first one again once that was emptied',
      'peso',
      {
        set: correct('book', { main: id('yen') }, 10),
        empty: correct('book', { main: null }, 11),
      },
    ],
    [
      'what was set, also if it was taken out',
      'yen',
      { set: correct('book', { main: id('yen') }, 10), out: remove('yen', 11) },
    ],
  ])('is %s', (_, main, more) => {
    const tables = fill([
      ...BASE,
      ...Object.entries(more).map(([at, one]) => [id(at), one] as const),
    ])
    expect(tables.get('settings')!.get('main')).toEqual({ currency: id(main) })
  })

  test('has no row in a book without one', () => {
    expect(fill([]).get('settings')).toEqual(new Map())
  })
})

describe('a feature', () => {
  test('brings its tables, which stand beside those of the core', () => {
    const tables = fill(BASE)
    expect(tables.get('made/groups')).toEqual(new Map([[id('cakes'), { name: 'Cakes' }]]))
    expect([...tables.keys()].filter((name) => name.includes('/'))).toEqual(['made/groups'])
  })

  test.each(['entries', 'made/groups'])('cannot bring a second table with the name %s', (name) => {
    const twice = [groups, { name, rows: () => new Map() }]
    expect(() => fill(BASE, features, twice)).toThrow(`two tables have the name ${name}`)
  })

  test('that is left out or switched off leaves every table of the core as it was', async () => {
    const seen = { groups: 0, must: 0 }
    await fc.assert(
      fc.property(histories('made/group'), (texts) => {
        const journal = journalOf(texts)
        const own = listOf(fillTables(journal, NONE, [groups]))
        const core = own.slice(0, -1)
        expect(listOf(fillTables(journal, NONE, []))).toStrictEqual(core)
        const off = write('switch', { features: ['made'], on: false }, 9e9)
        expect(listOf(fill([...texts, [id('off'), off]]))).toStrictEqual([
          ...core,
          ['made/groups', []],
        ])
        seen.groups += own.at(-1)![1].length
        for (const { state, raw } of journal.checked.values()) {
          if (raw?.must && state === 'counts') seen.must++
        }
      }),
    )
    expect(Math.min(seen.groups, seen.must)).toBeGreaterThan(50)
  })

  describe('with a table of its own', () => {
    const bring = (row: unknown) =>
      fill(BASE, features, [tableOf('made/rows', () => new Map([['one', row as Row]]))])
        .get('made/rows')!
        .get('one')

    test('has rows of plain data, in which a part that is undefined is left out', () => {
      const row = { a: [1, [0.5, { b: 'x', c: undefined }], null], d: undefined, e: '🍰', f: true }
      expect(bring(row)).toStrictEqual({ a: [1, [0.5, { b: 'x' }], null], e: '🍰', f: true })
    })

    test.each([
      ['undefined in a list', [undefined]],
      ['a gap in a list', [1].concat(Array<number>(1), 2)],
      ['NaN', Number.NaN],
      ['a number without an end', Number.POSITIVE_INFINITY],
      ['one below zero', Number.NEGATIVE_INFINITY],
      ['-0', -0],
      ['half a character', '🍰'.slice(0, 1)],
      ['a whole number without a limit', 1n],
      ['a function', () => 1],
      ['a date', new Date(0)],
      ['a map', new Map()],
      ['what a search in a text found', /b(?<c>.)/.exec('abc')],
      ['a list of a kind of its own', new (class extends Array<number> {})()],
      ['a part whose name is a symbol', { [Symbol('a')]: 1 }],
      ['a symbol on a list', Object.assign([1], { [Symbol('a')]: 1 })],
    ])('refuses %s, at any depth, and says nothing of what was in the row', (_, held) => {
      const message = 'a row of made/rows holds something that cannot be stored as it is'
      for (const row of [{ held }, { list: [{ held }] }]) {
        expect(() => bring(row)).toThrow(new TypeError(message))
      }
    })

    test('refuses a list with an amount that a failed search put beside its items', () => {
      const amounts: Money[] = [money(3)]
      const at = amounts.findIndex((one) => one.currency === id('yen'))
      amounts[at] = money(5, 'yen')
      // The types see nothing wrong with it
      const row: Row = { amounts }
      expect(() => bring(row)).toThrow(TypeError)
      // Not even if a gap makes up for it in number
      expect(() => bring({ amounts: Object.assign(Array<Money>(1), { '-1': money(5) }) })).toThrow(
        TypeError,
      )
    })

    test('refuses a table or a row that was put beside the others in the same way', () => {
      const tables = Object.assign([groups], { '-1': tableOf('made/rows', () => new Map()) })
      expect(() => fill(BASE, features, tables)).toThrow('the list of tables holds something')
      const rows = Object.assign(new Map(), { one: { a: 1 } })
      const more = [tableOf('made/rows', () => rows)]
      expect(() => fill(BASE, features, more)).toThrow('made/rows holds something besides its rows')
    })

    test('refuses half a character wherever a row, its key or its table has a name', () => {
      const [half, other] = ['🍰'.slice(0, 1), '💰'.slice(0, 1)]
      // Two of them that differ here would be one and the same key in a store
      const keys = new Map([half, other].map((key) => [key, { a: 1 }]))
      const key = new TypeError('a key of made/rows cannot be stored as it is')
      expect(() => fill(BASE, features, [tableOf('made/rows', () => keys)])).toThrow(key)
      const name = new TypeError('the name of a table cannot be stored as it is')
      const twice = [half, half].map((one) => tableOf(one, () => new Map()))
      expect(() => fill(BASE, features, twice)).toThrow(name)
      for (const row of [{ [half]: 1 }, { a: [{ [half]: undefined }] }]) {
        expect(() => bring(row)).toThrow(TypeError)
      }
      const whole = new Map([['🍰', { '💰': 1 }]])
      const tables = fill(BASE, features, [tableOf('made/🍰', () => whole)])
      expect(tables.get('made/🍰')).toEqual(whole)
    })

    test('keeps a part that is hidden, and one with any name', () => {
      const hidden = Object.defineProperty({ a: 1 }, 'b', { value: 2 })
      expect(bring({ held: hidden })).toStrictEqual({ held: { a: 1, b: 2 } })
      const odd = JSON.parse('{"__proto__":1}')
      expect(JSON.stringify(bring(odd))).toBe('{"__proto__":1}')
    })

    test('is refused by the types where they can tell', () => {
      // @ts-expect-error -- undefined in a list
      const list: Row = { held: [undefined] }
      // @ts-expect-error -- a whole number without a limit
      const big: Row = { held: 1n }
      // @ts-expect-error -- a date
      const date: Row = { held: new Date(0) }
      // @ts-expect-error -- a map
      const map: Row = { held: new Map() }
      for (const row of [list, big, date, map]) expect(() => bring(row)).toThrow(TypeError)
    })
  })
})

describe('an app that does not know the kind of a feature', () => {
  const day = realDay('2027-01-31')
  const must = { must: ['made/group'] }
  const body = { account: id('cash'), amount: money(5), category: id('cakes'), day: '2027-01-11' }
  const fix = { of: id('A'), set: { amount: money(7) }, was: {} }
  /** What is in cash, and what became of the expense and its correction */
  const look = (more: [object, object], kinds: object) => {
    const journal = journalOf(
      [
        ...BASE,
        [id('A'), write('expense', body, 10, more[0])],
        [id('F'), write('correct', fix, 11, more[1])],
      ],
      kinds,
    )
    const { amount } = balancesOn(journal, day, NONE).accounts.get(id('cash'))!
    const tables = fillTables(journal, NONE, [])
    const states = [id('A'), id('F')].map((one) => journal.checked.get(one)!.state)
    return [(amount as Money).minor, tables.get('entries')!.size, ...states]
  }

  test('has the same balances without `must`, and leaves out and reports what has it there', () => {
    const all = [893, 1, 'counts', 'counts']
    for (const more of [
      [{}, {}],
      [{}, must],
      [must, {}],
      [must, must],
    ] as [object, object][]) {
      expect(look(more, features)).toEqual(all)
    }
    expect(look([{}, {}], {})).toEqual(all)
    // The value before the correction holds
    expect(look([{}, must], {})).toEqual([895, 1, 'counts', 'missing'])
    expect(look([must, {}], {})).toEqual([900, 0, 'missing', 'counts'])
    expect(look([must, must], {})).toEqual([900, 0, 'missing', 'missing'])
  })

  test('fills every table of the core alike, as long as nothing has it in `must`', async () => {
    let without = 0
    await fc.assert(
      fc.property(histories('made/group'), (texts) => {
        const needs = texts.filter(([, text]) => text.includes('"must"'))
        const { checked } = journalOf(texts, {})
        for (const [one] of needs) expect(checked.get(one)!.state).toBe('missing')
        without += needs.length
        const free = texts.filter((one) => !needs.includes(one))
        expect(listOf(fill(free, {}, []))).toStrictEqual(listOf(fill(free, features, [])))
      }),
    )
    expect(without).toBeGreaterThan(50)
  })
})

describe('made-up histories', () => {
  const stored = (tables: ReturnType<typeof fillTables>): ReturnType<typeof listOf> =>
    JSON.parse(JSON.stringify(listOf(tables)))

  test('a balance on any day comes out of stored rows as balancesOn() has it', async () => {
    const seen = { later: 0, open: 0 }
    await fc.assert(
      fc.property(histories('made/group'), (texts) => {
        const journal: Journal<typeof features> = journalOf(texts)
        const rows = new Map(stored(fillTables(journal, NONE, [])))
        const moves = rows.get('moves')!.map(([, row]) => row as Row & Part)
        for (const day of ['2026-12-31', '2027-01-13', '2027-01-16', '2027-02-01'].map(realDay)) {
          const { accounts, currencies, questions } = balancesOn(journal, day, NONE)
          expect(rows.get('balances')!.map(([one]) => one)).toEqual([...accounts.keys()])
          for (const [account, { counted, last }] of rows.get('balances')!) {
            const found = accounts.get(account as EntryId)!
            const own = moves.filter((one) => one.account === account)
            const { amount, held } = addUp(counted as Money, own, day)
            expect([amount, last]).toEqual([found.amount, found.last])
            expect(held.map(({ entry, setter, clock }) => [entry, setter, clock])).toEqual(
              found.moves.map((one) => [one.id, one.setter, one.written.clock]),
            )
            seen.later += own.length - held.length
          }
          const inSight = rows.get('currencies')!.filter(([, one]) => one.isInSight)
          expect(inSight.map(([one]) => one)).toEqual([...currencies])
          // Every question can be read from the rows as well
          const open = moves.filter((one) => !('isIn' in one)).map((one) => one.entry)
          const apart = rows.get('entries')!.filter(([, one]) => one.isApart)
          expect([...apart.map(([one]) => one), ...open]).toEqual(questions.map((one) => one.entry))
          seen.open += open.length
        }
      }),
      { numRuns: 200 },
    )
    expect(Math.min(seen.later, seen.open)).toBeGreaterThan(50)
  })

  test('any order of arrival gives the same tables, and each row is equal to its stored copy', async () => {
    await fc.assert(
      fc.property(arrivals('made/group'), ([texts, mixed]) => {
        const tables = fill(texts)
        expect(listOf(fill(mixed))).toStrictEqual(listOf(tables))
        expect(stored(tables)).toStrictEqual(listOf(tables))
      }),
      { numRuns: 200 },
    )
  })
})
