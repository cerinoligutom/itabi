import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'

import {
  answersIn,
  balancesOn,
  isIn,
  lastCountsIn,
  movesIn,
  stretchesIn,
  type Move,
} from './balances.ts'
import { day as realDay } from './day.ts'
import { readEntry } from './entry.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'
import { merge, type Journal } from './merge.ts'
import { exact, TOO_LARGE, type Sum } from './money.ts'
import { entryOf, kind } from './shapes.ts'
import { madeUpId, madeUpText } from './testing/made-up.ts'
import { TEN } from './testing/ten.ts'

// A made-up feature whose entries use an account, as money that is still to come will
const features = { 'made/plan': kind(z.object({ account: entryOf('account') }), ['account']) }
type Texts = readonly (readonly [name: string, text: string])[]
type Place = { by?: string; number?: number; offset?: number; order?: string; more?: object }

const BOOK = madeUpId('book') as BookId
const MOST = 999_999_999_999_999
const id = (name: string) => madeUpId(name) as EntryId
const money = (minor: number, currency = 'peso') => ({ currency: id(currency), minor })
/** A time in Manila */
const time = (text: string) => Date.parse(`${text}+08:00`)

let writers = 0
/** Written at a time by a clock in Manila. Each entry has a device of its own, unless the test names one */
const write = (what: string, body: unknown, when: string, place: Place = {}): string => {
  const { by = `device ${writers++}`, number = 1, offset = 480, order = when, more } = place
  const written = { at: time(order), clock: time(when), number, offset, tick: 0, zone: 'Made/Up' }
  return madeUpText(what, body, 0, { by: madeUpId(by), written, ...more })
}
const account = (name: string, minor = 900, currency = 'peso', when = '2027-01-01T08:00') => {
  const body = { balance: money(minor, currency), name, type: 'hand' }
  // Its clock can be ahead, and its place in the order stays before everything else
  return [name, write('account', body, when, { order: '2027-01-01T08:00' })] as const
}
const BASE: Texts = [
  ['peso', write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, '2027-01-01T07:00')],
  ['yen', write('currency', { code: 'JPY', decimals: 0, symbol: '¥' }, '2027-01-01T07:01')],
  account('cash'),
  account('bank'),
  account('coins', 900, 'yen'),
]
const spend = (when: string, parts: object = {}, place?: Place) => {
  const body = { account: id('cash'), amount: money(5), day: when.slice(0, 10), ...parts }
  return write('expense', body, when, place)
}
const earn = (when: string, minor: number) =>
  write('income', { account: id('cash'), amount: money(minor), day: when.slice(0, 10) }, when)
const move = (when: string, parts: object = {}) => {
  const sides = { from: id('bank'), to: id('cash') }
  return write('transfer', { amount: money(100), day: when.slice(0, 10), ...sides, ...parts }, when)
}
const count = (
  when: string,
  minor: number,
  before = 'cash',
  knew: string[] = [],
  place?: Place,
) => {
  const body = { account: id('cash'), amount: money(minor), before: id(before), gap: 'other' }
  return write('count', { ...body, knew: knew.map(id).toSorted() }, when, place)
}
const correct = (of: string, set: object, when: string) =>
  write('correct', { of: id(of), set, was: {} }, when)
const remove = (of: string, when: string) => write('remove', { of: id(of), saw: [id(of)] }, when)
const putback = (of: string, when: string) => write('putback', { of: id(of) }, when)
const answer = (says: string, about: string[], day: string, when: string) =>
  write('answer', { about: about.map(id).toSorted(), day: id(day), says }, when)

const journalOf = (texts: Texts, held: string[] = []) => {
  const readings = new Map(texts.map(([name, one]) => [id(name), readEntry(one, features)]))
  return merge(readings, BOOK, features, new Set(held.map(id)))
}
const minorOf = (sum: Sum | undefined) => (typeof sum === 'object' ? sum.minor : sum)
const nameOf = (texts: Texts, one: EntryId) => texts.find(([name]) => id(name) === one)?.[0]
const open = (
  more: Texts,
  {
    day = '2027-01-31',
    held = [],
    labels = {},
  }: { day?: string; held?: string[]; labels?: object } = {},
) => {
  const texts = [...BASE, ...more]
  const devices = Object.entries(labels).map(([name, by]) => [id(name), madeUpId(by)] as const)
  const journal = journalOf(texts, held)
  const found = balancesOn(journal, realDay(day), new Map(devices) as Map<EntryId, DeviceId>)
  const names = (ids: Iterable<EntryId>) => Array.from(ids, (one) => nameOf(texts, one))
  return {
    ...found,
    state: (name: string) => journal.checked.get(id(name))?.state,
    amount: (name = 'cash') => minorOf(found.accounts.get(id(name))?.amount),
    last: (name = 'cash') => names([found.accounts.get(id(name))!.last])[0],
    moves: (name = 'cash') => names(found.accounts.get(id(name))!.moves.map((one) => one.id)),
    unexplained: (name = 'cash') =>
      Array.from(found.accounts.get(id(name))!.unexplained, ([one, sum]) => [
        nameOf(texts, one),
        minorOf(sum),
      ]),
    asked: found.questions.map((one) =>
      one.asks === 'apart'
        ? `apart ${nameOf(texts, one.entry)}`
        : names([one.entry, one.count, one.day]).join(' '),
    ),
    sight: [names(found.accounts.keys()).join(' '), names(found.currencies).join(' ')],
  }
}

test('the ten entries of the decision record, as it works them out', () => {
  const at = (most: number) => {
    const texts = Object.values(TEN).slice(0, most)
    const readings = new Map(texts.map((one) => [one.id as EntryId, readEntry(one.text, {})]))
    const found = balancesOn(merge(readings, BOOK, {}), realDay('2027-01-11'), new Map())
    const cash = found.accounts.get(TEN.cash.id as EntryId)!
    const wallet = found.accounts.get(TEN.wallet.id as EntryId)!
    const gap = cash.unexplained.get(TEN.count.id as EntryId)
    return [minorOf(cash.amount), minorOf(gap), minorOf(wallet.amount), found.questions]
  }
  expect(at(5)).toEqual([325000, undefined, 418000, []])
  expect(at(7)).toEqual([398500, undefined, 316500, []])
  expect(at(8)).toEqual([390000, -8500, 316500, []])
  expect(at(9)).toEqual([390000, -9400, 316500, []])
  expect(at(10)).toEqual([390000, -35000, 316500, []])
})

describe('the balance', () => {
  const texts: Texts = [
    ['A', spend('2027-01-05T12:00')],
    ['B', earn('2027-01-06T12:00', 70)],
    ['C', move('2027-01-07T12:00', { fee: { amount: money(3) } })],
  ]

  test('starts from the account, and every kind goes its own way', () => {
    const { amount, last, unexplained, asked } = open(texts)
    expect([amount(), amount('bank'), amount('coins')]).toEqual([
      900 - 5 + 70 + 100,
      900 - 103,
      900,
    ])
    expect([last(), unexplained(), asked]).toEqual(['cash', [], []])
  })

  test('has everything up to the day on screen, and that day is part of it', () => {
    const on = (day: string) => open(texts, { day }).amount()
    expect(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'].map(on)).toEqual([
      900, 895, 965, 1065,
    ])
  })

  test('starts from the last count, and only what is not in it is added', () => {
    const counted: Texts = [...texts, ['one', count('2027-01-06T18:00', 1000, 'cash', ['A', 'B'])]]
    const { amount, last, unexplained } = open(counted)
    expect([last(), amount(), unexplained()]).toEqual(['one', 1100, [['one', 1000 - 965]]])
  })

  test('has what the count lists, even for a day that is still to come', () => {
    const counted: Texts = [
      ['A', spend('2027-01-05T12:00', { day: '2027-01-20' })],
      ['one', count('2027-01-06T18:00', 1000, 'cash', ['A'])],
    ]
    const early = open(counted, { day: '2027-01-06' })
    expect([early.amount(), early.moves(), early.unexplained()]).toEqual([
      1000,
      ['A'],
      [['one', 105]],
    ])
    expect(open(counted).amount()).toBe(1000)
  })

  test('goes by what holds now: corrected, moved, taken out and put back', () => {
    const then = (...more: Texts) => {
      const { amount } = open([...texts, ...more])
      return [amount(), amount('bank')]
    }
    expect(then(['x', correct('A', { amount: money(50) }, '2027-01-08T12:00')])).toEqual([
      1020, 797,
    ])
    expect(then(['x', correct('A', { account: id('bank') }, '2027-01-08T12:00')])).toEqual([
      1070, 792,
    ])
    expect(then(['x', correct('C', { fee: null }, '2027-01-08T12:00')])).toEqual([1065, 800])
    expect(then(['x', correct('cash', { balance: money(0) }, '2027-01-08T12:00')])).toEqual([
      165, 797,
    ])
    const cut = ['x', remove('B', '2027-01-08T12:00')] as const
    expect(then(cut)).toEqual([995, 797])
    expect(then(cut, ['y', putback('B', '2027-01-08T13:00')])).toEqual([1065, 797])
  })

  test('names the entries that make it up, for the `knew` of a new count', () => {
    const more: Texts = [
      ...texts,
      ['one', count('2027-01-06T12:10', 1000, 'cash', ['A'])],
      ['D', spend('2027-01-08T12:00', { day: '2027-01-09' })],
      ['moved', correct('A', { day: '2027-01-04' }, '2027-01-08T13:00')],
    ]
    const now = open(more, { day: '2027-01-08' })
    expect(now.moves()).toEqual(['A', 'B', 'C'])
    // What is asked about is in the balance as well, because it is not in the count
    expect(now.asked).toEqual(['B one B'])
    const setters = now.accounts.get(id('cash'))!.moves.map(({ setter }) => setter)
    expect(setters).toEqual([id('moved'), id('B'), id('C')])
    // A count of just that amount, which lists them, has nothing to explain
    const knew = ['moved', 'B', 'C']
    const next = count('2027-01-08T14:00', Number(now.amount()), 'one', knew)
    const after = open([...more, ['two', next]], { day: '2027-01-08' })
    expect([after.amount(), after.unexplained()[0], after.asked]).toEqual([
      now.amount(),
      ['two', 0],
      [],
    ])
  })
})

describe('the last count', () => {
  const one = ['one', count('2027-01-05T12:00', 100)] as const
  const late = (name: string, before: string, when = '2027-01-06T12:00', order = when) =>
    [name, count(when, 200, before, [], { order })] as const

  test('is the one that builds on the others, even if its clock runs behind', () => {
    const two = late('two', 'one', '2027-01-04T12:00', '2027-01-05T13:00')
    const { last, unexplained, amount } = open([one, two])
    expect([last(), amount(), unexplained()]).toEqual([
      'two',
      200,
      [
        ['two', 100],
        ['one', -800],
      ],
    ])
  })

  test('is the latest by the clock if none builds on the other, and then the later one', () => {
    const behind = late('two', 'cash', '2027-01-04T12:00', '2027-01-05T13:00')
    expect(open([one, behind]).last()).toBe('one')
    expect(open([one, behind]).unexplained()).toEqual([['one', -800]])
    expect(open([one, late('two', 'cash')]).last()).toBe('two')
    const same = late('two', 'cash', '2027-01-05T12:00', '2027-01-05T13:00')
    expect(open([one, same]).last()).toBe('two')
    expect(open([same, one]).last()).toBe('two')
  })

  test('also leaves out those that it builds on through one that was taken out', () => {
    // Without `two`, `three` still builds on `one`, whose clock ran ahead
    const ahead = ['one', count('2027-01-20T12:00', 100, 'cash', [], { order: '2027-01-02T12:00' })]
    const texts = [ahead, late('two', 'one'), late('three', 'two', '2027-01-07T12:00')] as Texts
    const { last, unexplained } = open([...texts, ['cut', remove('two', '2027-01-08T12:00')]])
    expect([last(), unexplained()]).toEqual([
      'three',
      [
        ['three', 100],
        ['one', -800],
      ],
    ])
  })

  test('is the one before it once it is taken out, which then hides nothing', () => {
    const texts: Texts = [one, late('two', 'one'), ['cut', remove('two', '2027-01-08T12:00')]]
    expect([open(texts).last(), open(texts).unexplained()]).toEqual(['one', [['one', -800]]])
    const none = open([...texts, ['all', remove('one', '2027-01-09T12:00')]])
    expect([none.last(), none.amount(), none.unexplained()]).toEqual(['cash', 900, []])
  })

  test('has a row that ends at the account where a name leads nowhere or elsewhere', () => {
    const other = { account: id('bank'), amount: money(5), before: id('bank'), gap: 'other' }
    const texts: Texts = [
      ['A', spend('2027-01-03T12:00')],
      ['other', write('count', { ...other, knew: [] }, '2027-01-04T12:00')],
      ['wrong', count('2027-01-04T12:00', MOST + 1)],
      one,
    ]
    for (const before of ['gone', 'A', 'other', 'bank', 'wrong', 'cash']) {
      const { last, unexplained } = open([...texts, late('two', before)])
      expect([last(), unexplained()]).toEqual(['two', [['two', 200 - 895]]])
    }
  })

  test('has its amount corrected, and the time at which it was counted stays', () => {
    const { amount, unexplained } = open([
      one,
      ['A', spend('2027-01-07T12:00')],
      ['fix', correct('one', { amount: money(300) }, '2027-01-09T12:00')],
    ])
    expect([amount(), unexplained()]).toEqual([295, [['one', -600]]])
  })
})

test('an unexplained part has what only one of the two counts has in it, either way', () => {
  const { unexplained, amount } = open([
    ['A', spend('2027-01-05T12:00', { amount: money(1) })],
    ['B', spend('2027-01-05T12:00', { amount: money(10), day: '2027-01-20' })],
    ['one', count('2027-01-05T13:00', 800, 'cash', ['A', 'B'])],
    ['C', spend('2027-01-06T12:00', { amount: money(200) })],
    // It no longer has B, whose day is still to come
    ['two', count('2027-01-08T13:00', 700, 'one')],
  ])
  expect(unexplained()).toEqual([
    ['two', 700 - 800 + 200 - 10],
    ['one', 800 - 900 + 11],
  ])
  expect(amount()).toBe(690)
})

describe('whether a purchase is already in a count', () => {
  // The count says 500, so the balance is 500 with the purchase in it and 495 without
  const settled = (texts: Texts, options?: Parameters<typeof open>[1]) => {
    const { amount, asked } = open(texts, options)
    if (asked.length > 0) expect([amount(), asked]).toEqual([495, ['A one A']])
    return asked.length > 0 ? 'asks' : amount() === 500 ? 'in' : 'not in'
  }
  const COUNT = '2027-01-10T12:00'
  const one = (knew: string[] = [], place?: Place) =>
    ['one', count(COUNT, 500, 'cash', knew, place)] as const
  const A = (when: string, day = when.slice(0, 10), place?: Place) =>
    ['A', spend(when, { day }, place)] as const

  test('first goes by `knew`, which lists the entry that sets its day', () => {
    const late = A('2027-01-12T12:00', '2027-01-12', { order: '2027-01-10T11:00' })
    expect(settled([late, one()])).toBe('not in')
    expect(settled([late, one(['A'])])).toBe('in')
  })

  test('is judged anew once its day is corrected, unless the count lists that correction', () => {
    const typed = A('2027-01-10T11:50')
    const fix = (day: string, when: string) => ['fix', correct('A', { day }, when)] as const
    const after = fix('2027-01-12', '2027-01-13T12:00')
    expect(settled([typed, one(['A'])])).toBe('in')
    expect(settled([typed, one(['A']), after])).toBe('not in')
    const before = fix('2027-01-12', '2027-01-10T11:55')
    expect(settled([typed, before, one(['A'])])).toBe('not in')
    expect(settled([typed, before, one(['fix'])])).toBe('in')
    // Of another part, a correction changes nothing about it
    const named = ['fix', correct('A', { name: 'B' }, '2027-01-13T12:00')] as const
    expect(settled([typed, one(['A']), named])).toBe('in')
    // And once the correction is taken out, the day is set by the purchase again
    const cut = ['cut', remove('fix', '2027-01-14T12:00')] as const
    expect(settled([typed, one(['A']), after, cut])).toBe('in')
  })

  test.each([
    // Midnight of the 11th in Manila, and a count 20 minutes before it, or not quite
    ['2027-01-10T23:40', 'not in'],
    ['2027-01-10T23:41', 'asks'],
  ])('is not in if its day began at least 20 minutes after the count: %s', (when, is) => {
    const late = A('2027-01-11T09:00', '2027-01-11', { order: '2027-01-10T20:00' })
    expect(settled([late, ['one', count(when, 500)]])).toBe(is)
  })

  test.each([
    ['2027-01-11T00:20', 'in'],
    ['2027-01-11T00:19', 'asks'],
  ])('is in if its day was over at least 20 minutes before the count: %s', (when, is) => {
    // It was written down much later than the count
    const typed = A('2027-01-13T12:00', '2027-01-10')
    expect(settled([['one', count(when, 500)], typed])).toBe(is)
  })

  test.each([
    ['2027-01-10T11:40', 'in'],
    ['2027-01-10T11:41', 'asks'],
    ['2027-01-10T18:00', 'asks'],
  ])('is in if it was written down at least 20 minutes before the count: %s', (when, is) => {
    expect(settled([A(when), one()])).toBe(is)
  })

  test('goes by when the purchase was written down, however late it was corrected', () => {
    const fix = ['fix', correct('A', { day: '2027-01-09' }, '2027-01-13T12:00')] as const
    expect(settled([A('2027-01-10T09:00'), one(), fix])).toBe('in')
    const same = ['fix', correct('A', { day: '2027-01-10' }, '2027-01-10T09:00')] as const
    const typed = A('2027-01-10T18:00', '2027-01-09', { order: '2027-01-10T08:00' })
    const { asked } = open([typed, same, one()])
    expect(asked).toEqual(['A one fix'])
  })

  test('has a day that lasts from its first start to its last end, by both distances to UTC', () => {
    // The 11th begins in Manila at 16:00 UTC on the 10th, and ends in New York at 05:00 UTC on the 12th
    const written = (offset: number) =>
      A('2027-01-13T12:00', '2027-01-11', { offset, order: '2027-01-08T12:00' })
    const counted = (utc: string, offset: number) =>
      [
        'one',
        count(
          new Date(Date.parse(utc) + 480 * 60_000).toISOString().slice(0, 16),
          500,
          'cash',
          [],
          { offset },
        ),
      ] as const
    for (const [a, b] of [
      [480, -300],
      [-300, 480],
    ] as const) {
      expect(settled([written(a), counted('2027-01-10T15:40Z', b)])).toBe('not in')
      expect(settled([written(a), counted('2027-01-10T15:41Z', b)])).toBe('asks')
      expect(settled([written(a), counted('2027-01-12T05:19Z', b)])).toBe('asks')
      expect(settled([written(a), counted('2027-01-12T05:20Z', b)])).toBe('in')
    }
  })

  test.each([
    ['2027-01-11T00:00', 'asks'],
    ['2027-01-11T00:19', 'asks'],
    ['2027-01-11T00:20', 'not in'],
    ['2027-01-10T23:59', 'not in'],
  ])('has a day that starts one sooner if it was set in its first 20 minutes: %s', (when, is) => {
    const typed = A(when, '2027-01-11', { order: '2027-01-10T11:00' })
    expect(settled([typed, one()])).toBe(is)
  })

  test('goes by the clock and the distance to UTC of the correction that set the day', () => {
    const typed = A('2027-01-10T18:00', '2027-01-09', { order: '2027-01-10T08:00' })
    const fix = (when: string, offset = 480) => {
      const body = { of: id('A'), set: { day: '2027-01-11' }, was: {} }
      const written = { offset, order: '2027-01-10T11:00' }
      return ['fix', write('correct', body, when, written)] as const
    }
    const is = (...more: Texts) => open([typed, ...more]).asked.length > 0
    expect(is(fix('2027-01-11T00:10'), one())).toBe(true)
    expect(is(fix('2027-01-11T00:30'), one())).toBe(false)
    // Six hours further east, the 11th begins at 18:00 in Manila
    const late = ['one', count('2027-01-10T18:00', 500)] as const
    expect(is(fix('2027-01-12T12:00', 840), late)).toBe(true)
    expect(is(fix('2027-01-12T12:00'), late)).toBe(false)
  })

  test('is judged for the account as for any other count', () => {
    const when = (at: string) => open([['A', spend(at)]]).asked
    expect(when('2027-01-01T07:40')).toEqual([])
    expect(open([['A', spend('2027-01-01T07:40')]]).amount()).toBe(900)
    expect(when('2027-01-01T12:00')).toEqual(['A cash A'])
    expect(open([['A', spend('2027-01-02T12:00')]]).amount()).toBe(895)
  })

  test('is judged for each side of a transfer, by the count of that account', () => {
    const { amount, asked } = open([
      ['A', move('2027-01-10T18:00')],
      ['one', count(COUNT, 500, 'cash', ['A'], { order: '2027-01-10T19:00' })],
      [
        'two',
        write(
          'count',
          { account: id('bank'), amount: money(300), before: id('bank'), gap: 'other', knew: [] },
          COUNT,
          { order: '2027-01-10T19:00' },
        ),
      ],
    ])
    expect([amount(), amount('bank'), asked]).toEqual([500, 200, ['A two A']])
  })

  test('comes up as a question only about the last count', () => {
    const texts: Texts = [
      one(),
      A('2027-01-10T18:00'),
      ['two', count('2027-01-15T12:00', 600, 'one')],
    ]
    // Nobody settled it for the earlier one, so there it is not in
    const { asked, amount, unexplained } = open(texts)
    expect([asked, amount()]).toEqual([[], 600])
    expect(unexplained()).toEqual([
      ['two', 600 - 500 + 5],
      ['one', 500 - 900],
    ])
  })

  describe('on one and the same phone', () => {
    const blue = (number: number, more: Place = {}) => ({ by: 'blue', number, ...more })
    const early = A('2027-01-10T11:59', '2027-01-10', blue(4))

    test('goes by the order, without the 20 minutes', () => {
      expect(settled([early, one([], blue(5))])).toBe('in')
      expect(settled([early, one([], { by: 'red', number: 5 })])).toBe('asks')
      expect(settled([one([], blue(5)), A('2027-01-10T12:01', '2027-01-10', blue(6))])).toBe('asks')
      // Put back by half an hour, the clock says that the purchase came first. The order knows better
      const back = blue(6, { order: '2027-01-10T12:01' })
      expect(settled([one([], blue(5)), A('2027-01-10T11:31', '2027-01-10', back)])).toBe('asks')
    })

    test('has a day that is over when it is over, and still begins 20 minutes later', () => {
      const midnight = (when: string, minutes: string) =>
        settled([['one', count(minutes, 500, 'cash', [], blue(5))], A(when, '2027-01-10', blue(6))])
      expect(midnight('2027-01-12T12:00', '2027-01-11T00:00')).toBe('in')
      expect(midnight('2027-01-12T12:00', '2027-01-10T23:59')).toBe('asks')
      expect(midnight('2027-01-12T12:00', '2027-01-09T23:41')).toBe('asks')
      expect(midnight('2027-01-12T12:00', '2027-01-09T23:40')).toBe('not in')
    })

    // The purchase is number 3, the count is number 5, and this stands between them
    const between = (text: string | undefined, options?: Parameters<typeof open>[1]) => {
      const texts = [A('2027-01-10T11:55', '2027-01-10', blue(3)), one([], blue(5))]
      return settled(text ? [...texts, ['mid', text]] : texts, options)
    }
    const MID = '2027-01-10T11:57'

    test('needs each number between the two', () => {
      expect(between(undefined)).toBe('asks')
      expect(between(spend(MID, { account: id('bank') }, blue(4)))).toBe('in')
      expect(between(spend(MID, { account: id('bank') }, { by: 'red', number: 4 }))).toBe('asks')
    })

    test('needs each of them only once, the purchase and the count included', () => {
      const texts: Texts = [early, one([], blue(5))]
      for (const number of [4, 5]) {
        const twin = [
          'twin',
          spend('2027-01-02T12:00', { account: id('bank') }, blue(number)),
        ] as const
        expect(settled([...texts, twin])).toBe('asks')
        expect(settled([twin, ...texts])).toBe('asks')
      }
      // Two that share a number are not of one phone either, so the 20 minutes stay
      expect(settled([A('2027-01-10T11:00', '2027-01-10', blue(5)), one([], blue(5))])).toBe('in')
      expect(settled([A('2027-01-10T11:50', '2027-01-10', blue(5)), one([], blue(5))])).toBe('asks')
      const mid = spend(MID, { account: id('bank') }, blue(4))
      expect(
        settled([
          A('2027-01-10T11:55', '2027-01-10', blue(3)),
          one([], blue(5)),
          ['mid', mid],
          ['twin', mid],
        ]),
      ).toBe('asks')
    })

    test('needs each of them later in the order than the one before', () => {
      const late = blue(4, { order: '2027-01-10T12:30' })
      expect(between(spend(MID, { account: id('bank') }, late))).toBe('asks')
      const soon = blue(4, { order: '2027-01-10T11:00' })
      expect(between(spend(MID, { account: id('bank') }, soon))).toBe('asks')
    })

    test('has every entry with a place in the order take part, also one that never counts', () => {
      const at = blue(4)
      const wrong = { by: 'blue', number: 4, more: { by: madeUpId('blue') } }
      const texts = {
        wrong: spend(MID, { amount: money(-1) }, wrong),
        missing: spend(MID, {}, { ...at, more: { by: madeUpId('blue'), must: ['made up'] } }),
        unknown: write('later/kind', {}, MID, at),
      }
      for (const [state, text] of Object.entries(texts)) {
        expect(open([['mid', text]]).state('mid')).toBe(state)
        expect(between(text)).toBe('in')
      }
      // Also one that was taken out, or belongs to a feature that is switched off
      const cut = ['cut', remove('mid', '2027-01-12T12:00')] as const
      const plan = write('made/plan', { account: id('bank') }, MID, at)
      const off = [
        'off',
        write('switch', { features: ['made'], on: false }, '2027-01-12T12:00'),
      ] as const
      const ends = [A('2027-01-10T11:55', '2027-01-10', blue(3)), one([], blue(5))]
      expect(settled([...ends, ['mid', plan], cut])).toBe('in')
      expect(settled([...ends, ['mid', plan], off])).toBe('in')
    })

    test('has none take part that waits, was refused, or has no place in the order', () => {
      const text = spend(MID, { account: id('bank') }, blue(4))
      expect(between(text, { held: ['mid'] })).toBe('asks')
      expect(between(text.replace('"form":1', '"form":2'))).toBe('asks')
      expect(between(text.replace('"tick":0', '"tick":-1'))).toBe('asks')
      // One that is held does not make a number come twice either
      const twin = ['twin', spend(MID, { account: id('bank') }, blue(4))] as const
      expect(settled([early, one([], blue(5)), twin], { held: ['twin'] })).toBe('in')
    })

    test('goes by the label where the text names no device', () => {
      const text = spend(MID, {}, { ...blue(4), more: { by: 'nobody' } })
      expect(between(text, { labels: { mid: 'blue' } })).toBe('in')
      expect(between(text, { labels: { mid: 'red' } })).toBe('asks')
    })
  })

  describe('is settled by an answer', () => {
    const typed = A('2027-01-10T18:00')
    const texts: Texts = [one(), typed]
    const say = (name: string, says: string, about = ['A', 'one'], day = 'A', at = '20:00') =>
      [name, answer(says, about, day, `2027-01-10T${at}`)] as const

    test('which says what came first, about the count or the account', () => {
      expect(settled(texts)).toBe('asks')
      expect(settled([...texts, say('x', 'before')])).toBe('in')
      expect(settled([...texts, say('x', 'after')])).toBe('not in')
      const first: Texts = [['A', spend('2027-01-01T12:00')]]
      const about = (says: string) =>
        open([...first, ['x', answer(says, ['A', 'cash'], 'A', '2027-01-02T12:00')]])
      expect([about('before').amount(), about('after').amount()]).toEqual([900, 895])
      expect([...about('before').asked, ...about('after').asked]).toEqual([])
    })

    test('only if nothing before it settles that already', () => {
      const early: Texts = [A('2027-01-10T09:00'), one()]
      expect(settled([...early, say('x', 'after')])).toBe('in')
      expect(settled([typed, one(['A'], { order: '2027-01-10T19:00' }), say('x', 'after')])).toBe(
        'in',
      )
    })

    test('only if it is about these two and nothing else', () => {
      const more = ['B', spend('2027-01-10T18:00', { account: id('bank') })] as const
      for (const about of [
        ['A'],
        ['one'],
        ['A', 'B'],
        ['A', 'B', 'one'],
        ['B', 'one'],
        ['A', 'one', 'z'],
        ['A', 'cash'],
      ]) {
        expect(settled([...texts, more, say('x', 'before', about)])).toBe('asks')
      }
      expect(settled([...texts, say('x', 'two')])).toBe('asks')
      expect(settled([...texts, say('x', 'perhaps')])).toBe('asks')
    })

    test('of which the last one that is there decides', () => {
      const both = [say('x', 'before'), say('y', 'after', undefined, undefined, '21:00')]
      expect(settled([...texts, ...both])).toBe('not in')
      expect(settled([...texts, ...both.toReversed()])).toBe('not in')
      const cut = (name: string) => [`no ${name}`, remove(name, '2027-01-11T12:00')] as const
      expect(settled([...texts, ...both, cut('y')])).toBe('in')
      expect(settled([...texts, ...both, cut('y'), cut('x')])).toBe('asks')
    })

    test('only while the day is set by the entry that it names', () => {
      const fix = ['fix', correct('A', { day: '2027-01-10' }, '2027-01-10T19:00')] as const
      const says = (...more: Texts) => open([...texts, fix, ...more])
      expect(says(say('x', 'before')).asked).toEqual(['A one fix'])
      expect(says(say('x', 'before', undefined, 'fix')).amount()).toBe(500)
      // A later answer that no longer holds does not stand in the way of one that does
      const old = say('y', 'after', undefined, 'A', '21:00')
      expect(says(say('x', 'before', undefined, 'fix'), old).amount()).toBe(500)
    })
  })
})

describe('what only goes wrong together', () => {
  const fix = (name: string, set: object, when = '2027-01-08T12:00') =>
    [name, correct('A', set, when)] as const
  const moved = ['A', move('2027-01-07T12:00', { fee: { amount: money(1) } })] as const
  const spent = ['A', spend('2027-01-07T12:00')] as const

  test.each<[string, Texts]>([
    ['one account on both sides', [moved, fix('x', { from: id('cash') })]],
    [
      'both sides changed apart',
      [moved, fix('x', { from: id('cash') }), fix('y', { to: id('cash') })],
    ],
    ['an account in another currency', [spent, fix('x', { account: id('coins') })]],
    ['an amount in another currency', [spent, fix('x', { amount: money(5, 'yen') })]],
    ['one side in another currency', [moved, fix('x', { to: id('coins') })]],
    ['the other side in another currency', [moved, fix('x', { from: id('coins') })]],
    ['a fee in another currency', [moved, fix('x', { fee: { amount: money(1, 'yen') } })]],
    ['typed that way', [['A', spend('2027-01-07T12:00', { amount: money(5, 'yen') })]]],
  ])('stays out of the sums, and is asked about instead of a count: %s', (_, texts) => {
    // Counted on the same day, so that there is something to ask about the count as well
    const day = count('2027-01-07T11:00', 500, 'cash', [], { order: '2027-01-06T12:00' })
    const { amount, asked, moves } = open([...texts, ['one', day]])
    expect([amount(), amount('bank'), amount('coins')]).toEqual([500, 900, 900])
    expect([asked, moves()]).toEqual([['apart A'], []])
  })

  test('counts once a correction puts it right, or if they fit together again', () => {
    const swap = [fix('x', { from: id('cash') }), fix('y', { to: id('bank') }, '2027-01-08T13:00')]
    const { amount, asked } = open([moved, ...swap])
    expect([amount(), amount('bank'), asked]).toEqual([900 - 101, 1000, []])
    const typed = ['A', spend('2027-01-07T12:00', { amount: money(5, 'yen') })] as const
    expect(open([typed, fix('x', { account: id('coins') })]).amount('coins')).toBe(895)
  })
})

describe('what was taken out', () => {
  const cut = (name: string) => [`no ${name}`, remove(name, '2027-01-20T12:00')] as const

  test('leaves sight, a currency with its last account', () => {
    expect(open([]).sight).toEqual(['bank cash coins', 'peso yen'])
    expect(open([cut('coins')]).sight).toEqual(['bank cash', 'peso yen'])
    expect(open([cut('yen')]).sight).toEqual(['bank cash coins', 'peso yen'])
    expect(open([cut('coins'), cut('yen')]).sight).toEqual(['bank cash', 'peso'])
  })

  test.each<[string, string]>([
    ['a purchase', spend('2027-01-07T12:00', { account: id('coins'), amount: money(5, 'yen') })],
    ['what only goes wrong together', spend('2027-01-07T12:00', { account: id('coins') })],
    ['one side of a transfer', move('2027-01-07T12:00', { from: id('coins') })],
    ['the other side', move('2027-01-07T12:00', { to: id('coins') })],
    [
      'a count',
      write(
        'count',
        {
          account: id('coins'),
          amount: money(5, 'yen'),
          before: id('coins'),
          gap: 'other',
          knew: [],
        },
        '2027-01-07T12:00',
      ),
    ],
    ['an entry of a feature', write('made/plan', { account: id('coins') }, '2027-01-07T12:00')],
  ])('stays in sight while it is used, with its currency: %s', (_, text) => {
    const used: Texts = [['A', text], cut('coins'), cut('yen')]
    expect(open(used).sight).toEqual(['bank cash coins', 'peso yen'])
    expect(open([...used, cut('A')]).sight).toEqual(['bank cash', 'peso'])
  })

  test('is used where an entry stands now, not where it was typed', () => {
    const texts: Texts = [
      ['A', spend('2027-01-07T12:00', { account: id('bank') })],
      cut('bank'),
      ['x', correct('A', { account: id('cash') }, '2027-01-08T12:00')],
    ]
    expect(open(texts).sight[0]).toBe('cash coins')
    expect(open([...texts, cut('x')]).sight[0]).toBe('bank cash coins')
    expect(open([...texts, cut('x')]).amount('bank')).toBe(895)
  })
})

describe('a number beyond the exact range', () => {
  const many = (most: number, name: string, text: (when: string) => string): Texts =>
    Array.from({ length: most }, (_, n) => [`${name} ${n}`, text(`2027-01-05T12:${10 + n}`)])
  const more = (most: number) => many(most, 'in', (when) => earn(when, MOST))
  const less = (most: number) => many(most, 'out', (when) => spend(when, { amount: money(MOST) }))

  test('comes out as too large, and every other balance stays', () => {
    const { amount, moves, asked } = open(more(10))
    expect([amount(), amount('bank'), asked]).toEqual([TOO_LARGE, 900, []])
    // A new count still needs them
    expect(moves()).toHaveLength(10)
    expect(open(more(9)).amount()).toBe(900 + 9 * MOST)
    expect(open(less(10)).amount()).toBe(TOO_LARGE)
  })

  test('leaves each entry that makes it up with its currency', () => {
    const yen = write(
      'income',
      { account: id('coins'), amount: money(7, 'yen'), day: '2027-01-05' },
      '2027-01-05T12:00',
    )
    const moved = move('2027-01-06T12:00', { fee: { amount: money(1) } })
    const nothing = spend('2027-01-07T12:00', { amount: money(0) })
    const { accounts } = open([...more(10), ['Y', yen], ['M', moved], ['N', nothing]])
    const amounts = (name: string) => accounts.get(id(name))!.moves.map(({ amount }) => amount)
    expect(accounts.get(id('cash'))!.amount).toBe(TOO_LARGE)
    const ten = Array.from({ length: 10 }, () => money(MOST))
    expect(amounts('cash')).toEqual([...ten, money(100), money(0)])
    expect(amounts('bank')).toEqual([money(-101)])
    expect(amounts('coins')).toEqual([money(7, 'yen')])
  })

  test('loses nothing on the way to a result that fits', () => {
    const odd = ['odd', earn('2027-01-04T12:00', 1)] as const
    for (const texts of [
      [...more(20), odd, ...less(20)],
      [...less(20), ...more(20), odd],
    ]) {
      expect(open(texts).amount()).toBe(901)
    }
  })

  test('in an unexplained part leaves the balance and the other parts', () => {
    const { amount, unexplained } = open([
      ...more(10),
      ['one', count('2027-01-07T12:00', 700)],
      ['two', count('2027-01-08T12:00', 600, 'one')],
    ])
    expect([amount(), unexplained()]).toEqual([
      600,
      [
        ['two', -100],
        ['one', TOO_LARGE],
      ],
    ])
  })
})

describe('made-up histories', () => {
  const step = fc.record({
    kind: fc.constantFrom(
      'spend',
      'spend',
      'earn',
      'move',
      'count',
      'count',
      'correct',
      'remove',
      'putback',
      'answer',
    ),
    after: fc.constantFrom(0, 5, 15, 25, 300, 1500),
    // How far the clock is off, where the writer is, and which of its numbers it leaves out
    off: fc.constantFrom(0, 0, 0, -30, 30, 4000),
    offset: fc.constantFrom(480, 480, -300),
    skips: fc.constantFrom(1, 1, 1, 1, 0, 2),
    by: fc.nat(1),
    days: fc.constantFrom(0, 0, 0, -1, 1, 5),
    of: fc.nat(),
    other: fc.nat(),
    minor: fc.oneof(fc.nat(50), fc.integer({ min: MOST - 3, max: MOST })),
  })
  // The clock that opened an account can be far ahead, even of the day on screen
  const opening = fc.constantFrom('2027-01-01T08:00', '2027-01-06T08:00', '2027-01-12T08:00')
  const book = fc.tuple(fc.array(step, { maxLength: 30 }), opening)
  const history = book.map(([steps, opened]) => {
    const base = BASE.map((one) => (one[0] === 'cash' ? account('cash', 900, 'peso', opened) : one))
    const texts: [string, string][] = []
    const numbers = [1, 1]
    let now = time('2027-01-01T12:00')
    steps.forEach(({ kind: what, after, off, offset, skips, by, days, of, other, minor }, n) => {
      now += after * 60_000
      const clock = now + off * 60_000
      const day = new Date(clock + offset * 60_000 + days * 86_400_000).toISOString().slice(0, 10)
      const names = [...base, ...texts].map(([name]) => name)
      const pick = (from: number, kinds: string) => {
        const some = names.filter((name) => kinds.includes(name[0]!))
        return some[from % some.length] ?? names[from % names.length]!
      }
      // Two of the accounts have one currency, and the third has another
      const where = ['cash', 'cash', 'bank', 'coins'][of % 4]!
      const sides = { from: id(where), to: id(['bank', 'cash', 'coins'][other % 3]!) }
      const held = money(minor, where === 'coins' ? 'yen' : 'peso')
      const log = pick(other, 'AEM')
      const before = pick(other, 'C')
      const body = {
        spend: () => ({ account: id(where), amount: held, day }),
        earn: () => ({ account: id(where), amount: held, day }),
        move: () => ({ amount: held, day, ...sides, fee: { amount: { ...held, minor: 1 } } }),
        count: () => ({
          account: id(where),
          amount: held,
          before: id(other % 3 ? before : where),
          gap: 'other',
          knew: names
            .filter((_, at) => (of >> (at % 16)) & 1)
            .map(id)
            .toSorted(),
        }),
        correct: () => ({
          of: id(log),
          set: [{ day }, { day }, { amount: held }, { from: id(where) }][of % 4],
          was: {},
        }),
        remove: () => ({ of: id(pick(of, 'AEMCF')), saw: [id(pick(of, 'AEMCF'))] }),
        putback: () => ({ of: id(pick(of, 'AEMC')) }),
        answer: () => ({
          about: [...new Set([id(log), id(pick(of, 'Cc'))])].toSorted(),
          day: id(other % 3 ? log : pick(of, 'F')),
          says: of % 2 ? 'before' : 'after',
        }),
      }[what]()
      const real = { spend: 'expense', earn: 'income', move: 'transfer' }[what as 'spend'] ?? what
      numbers[by]! += skips
      const written = { at: now, clock, number: numbers[by], offset, tick: n, zone: 'Made/Up' }
      const first = { spend: 'A', earn: 'E', move: 'M', count: 'C', correct: 'F' }[what as 'spend']
      const text = madeUpText(real, body, 0, { by: madeUpId(`phone ${by}`), written })
      texts.push([`${first ?? 'x'}${n}`, text])
    })
    return [...base, ...texts]
  })
  const days = fc.constantFrom('2027-01-02', '2027-01-04', '2027-01-08', '2027-02-10').map(realDay)
  const none = new Map<EntryId, DeviceId>()

  /** Works each account out again, move by move as the record has it, and in whole numbers without a limit */
  const compare = (texts: Texts, day: ReturnType<typeof realDay>) => {
    const journal = journalOf(texts) as unknown as Journal
    const { accounts, questions } = balancesOn(journal, day, none)
    const { moves } = movesIn(journal)
    const lasts = lastCountsIn(journal.entries)
    const stretches = stretchesIn(journal.checked, none)
    const answers = answersIn(journal.entries)
    const seen = { asked: questions.length, parts: 0, offScreen: 0 }
    for (const [name, found] of accounts) {
      const own = moves.get(name) ?? []
      const row = [lasts.get(name)!]
      for (let one = row[0]!.before; one; one = one.before) if (one.isThere) row.push(one)
      const inside = row.map((at) => own.filter((one) => isIn(one, at, stretches, answers)))
      const sum = (some: readonly Move[], but: readonly Move[] = []) =>
        some.reduce((all, one) => (but.includes(one) ? all : all + BigInt(one.amount.minor)), 0n)
      const last = row[0]!
      const first = row.at(-1)!
      const { currency } = first.amount
      const parts = row.slice(0, -1).map((here, at) => {
        const [now, before] = [inside[at]!, inside[at + 1]!]
        const grown = BigInt(here.amount.minor) - BigInt(row[at + 1]!.amount.minor)
        return [here.id, grown - sum(now, before) + sum(before, now)] as const
      })
      expect([...found.unexplained]).toEqual(parts.map(([at, part]) => [at, exact(part, currency)]))

      // Rule 5: what is in the last count, and everything up to the day on screen that is not
      const due = own.filter((one) => inside[0]!.includes(one) || one.midnight <= Date.parse(day))
      expect(found.moves).toEqual(due)
      const amount = BigInt(last.amount.minor) + sum(due, inside[0])
      expect(found.amount).toEqual(exact(amount, currency))
      // So the first count, what came since and the unexplained parts make it. What is in the first count is in
      // there already, also if the last one does not have it and its day is not on screen yet
      const unexplained = parts.reduce((all, [, part]) => all + part, 0n)
      const since = sum(due) - sum(inside.at(-1)!)
      expect(amount).toBe(BigInt(first.amount.minor) + since + unexplained)
      seen.parts += parts.length
      seen.offScreen += inside.at(-1)!.filter((one) => !due.includes(one)).length
    }
    return seen
  }

  test('every account adds up: its first count, what came since and the unexplained parts', async () => {
    const all = { asked: 0, parts: 0 }
    await fc.assert(
      fc.property(history, days, (texts, day) => {
        const seen = compare(texts, day)
        all.asked += seen.asked
        all.parts += seen.parts
      }),
      { numRuns: 400 },
    )
    // So that it is known to have looked at something
    expect(Math.min(all.asked, all.parts)).toBeGreaterThan(50)
  })

  test('an account adds up with an entry that only its first count has, and whose day is not on screen', () => {
    const texts: Texts = [
      BASE[0]!,
      account('cash', 100, 'peso', '2027-01-11T18:00'),
      ['A', spend('2027-01-11T19:00', {}, { order: '2027-01-02T12:00' })],
      ['x', answer('before', ['A', 'cash'], 'A', '2027-01-12T12:00')],
      ['one', count('2027-01-10T12:00', 100, 'cash', [], { order: '2027-01-13T12:00' })],
    ]
    const day = realDay('2027-01-10')
    expect(compare(texts, day)).toEqual({ asked: 0, parts: 1, offScreen: 1 })
    const cash = balancesOn(journalOf(texts), day, none).accounts.get(id('cash'))!
    expect([cash.amount, cash.moves]).toEqual([money(100), []])
    expect([...cash.unexplained]).toEqual([[id('one'), money(-5)]])
  })

  test('any order of arrival gives the same, in the same order', async () => {
    const arrivals = history.chain((texts) =>
      fc.tuple(fc.constant(texts), fc.shuffledSubarray(texts, { minLength: texts.length })),
    )
    const found = (texts: Texts, day: ReturnType<typeof realDay>) => {
      const { accounts, currencies, questions } = balancesOn(journalOf(texts), day, none)
      const each = [...accounts].map(([name, one]) => [name, one, [...one.unexplained]])
      return [each, [...currencies], questions]
    }
    await fc.assert(
      fc.property(arrivals, days, ([texts, mixed], day) => {
        expect(found(mixed, day)).toEqual(found(texts, day))
      }),
      { numRuns: 300 },
    )
  })
})
