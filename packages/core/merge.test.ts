import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { Checked } from './book.ts'
import { readEntry } from './entry.ts'
import type { BookId, EntryId } from './id.ts'
import { merge, removedIn, setterOf } from './merge.ts'
import { entryOf, kind, oneOf, text } from './shapes.ts'
import { madeUpId, madeUpText as write } from './testing/made-up.ts'
import { TEN } from './testing/ten.ts'

// A made-up feature that has categories, whose name the core cannot know
const features = {
  'made/group': kind(
    z.object({
      for: oneOf('spending', 'income'),
      name: text(200),
      parent: entryOf('category').optional(),
    }),
    ['name', 'parent'],
    'category',
  ),
}
type Texts = readonly (readonly [name: string, text: string])[]

const BOOK = madeUpId('book') as BookId
const id = (name: string) => madeUpId(name) as EntryId
const money = (minor: number, currency = 'peso') => ({ currency: id(currency), minor })
const BASE: Texts = [
  ['peso', write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, 1)],
  ['yen', write('currency', { code: 'JPY', decimals: 0, symbol: '¥' }, 2)],
  ['cash', write('account', { balance: money(900), name: 'Cash', type: 'hand' }, 3)],
  ['bank', write('account', { balance: money(900), name: 'Bank', type: 'debit' }, 4)],
  ['cakes', write('made/group', { for: 'spending', name: 'Cakes' }, 5)],
]
const spend = (at: number, parts: object = {}) =>
  write('expense', { account: id('cash'), amount: money(5), day: '2027-01-11', ...parts }, at)
const correct = (of: string, set: unknown, at: number, was = {}) =>
  write('correct', { of: id(of), set, was }, at)
/** Takes out what `saw` names, and always the first of them */
const remove = (saw: string[], at: number, parts: object = {}) =>
  write('remove', { of: id(saw[0]!), saw: saw.map(id).toSorted(), ...parts }, at)
const double = (of: string, stays: string, at: number, putbacks: string[] = []) =>
  remove([of, ...putbacks], at, { stays: id(stays) })
const putback = (of: string, at: number) => write('putback', { of: id(of) }, at)
const turn = (on: boolean, at: number, names = ['made']) =>
  write('switch', { features: names, on }, at)

const read = (texts: Texts) =>
  new Map(texts.map(([name, one]) => [id(name), readEntry(one, features)]))
const open = (texts: Texts, held: string[] = []) => {
  const journal = merge(read([...BASE, ...texts]), BOOK, features, new Set(held.map(id)))
  return {
    ...journal,
    now: (name: string) => journal.entries.get(id(name))?.now.body,
    setter: (name: string, part: string) => setterOf(journal, id(name), part),
    isThere: (name: string) => journal.entries.get(id(name))?.isThere,
    isOut: (name: string) => journal.removed.out.has(id(name)),
    by: (name: string) => journal.removed.by.get(id(name)),
  }
}
/** Which of some entries are there, such as `A C` */
const left = (texts: Texts, names = 'A B C D') => {
  const { isThere } = open(texts)
  return names
    .split(' ')
    .filter((name) => isThere(name))
    .join(' ')
}

test('the ten entries of the decision record: what was corrected, and then taken out', () => {
  const ten = Object.values(TEN)
  const at = (most: number) => {
    const texts = ten.slice(0, most).map((one) => [one.id, readEntry(one.text, {})] as const)
    const { entries } = merge(new Map(texts) as never, BOOK, {})
    return entries.get(TEN.snack.id as EntryId)!
  }
  expect(at(8)).toMatchObject({ isThere: true, now: { body: { amount: { minor: 26500 } } } })
  expect(at(9)).toMatchObject({
    isThere: true,
    typed: { body: { amount: { minor: 26500 } } },
    now: { body: { amount: { minor: 25600 }, day: '2027-01-11' } },
    changes: [{ by: TEN.fixed.id, part: 'amount', was: TEN.snack.id, isThere: true }],
  })
  expect(at(10)).toMatchObject({ isThere: false, now: { body: { amount: { minor: 25600 } } } })
})

describe('a correction', () => {
  const A = ['A', spend(10, { note: 'typed' })] as const

  test('of one part leaves the others, so two edits of different parts both count', () => {
    const { now, setter } = open([
      A,
      ['one', correct('A', { amount: money(7) }, 11)],
      ['two', correct('A', { day: '2027-01-12' }, 12)],
    ])
    expect(now('A')).toMatchObject({ amount: money(7), day: '2027-01-12', note: 'typed' })
    expect(['amount', 'day', 'note', 'name'].map((part) => setter('A', part))).toEqual([
      id('one'),
      id('two'),
      id('A'),
      undefined,
    ])
  })

  test('of the same part: the later one stands, and the history keeps both', () => {
    const was = { amount: id('A') }
    const { now, entries } = open([
      ['two', correct('A', { amount: money(8) }, 12, was)],
      A,
      ['one', correct('A', { account: id('bank'), amount: money(7) }, 11, was)],
    ])
    // The later one sets only the amount, so the move to the other account stays
    expect(now('A')).toMatchObject({ account: id('bank'), amount: money(8) })
    const { typed, changes } = entries.get(id('A'))!
    expect(typed.body).toMatchObject({ account: id('cash'), amount: money(5) })
    const change = { was: id('A'), isThere: true, part: 'amount' }
    expect(changes).toEqual([
      { ...change, by: id('one'), part: 'account', value: id('bank'), was: undefined },
      { ...change, by: id('one'), value: money(7) },
      { ...change, by: id('two'), value: money(8) },
    ])
  })

  test('with the same time as another goes by its ID, whichever came first', () => {
    const a = ['a', correct('A', { amount: money(7) }, 11)] as const
    const b = ['b', correct('A', { amount: money(8) }, 11)] as const
    for (const texts of [
      [A, a, b],
      [b, a, A],
    ]) {
      expect(open(texts).now('A')).toMatchObject({ amount: money(8) })
    }
  })

  test('that is taken out lets the value before it hold again, and stays in the history', () => {
    const texts: Texts = [
      A,
      ['one', correct('A', { amount: money(7) }, 11)],
      ['two', correct('A', { amount: money(8) }, 12)],
      ['cut', remove(['two'], 13)],
    ]
    const { now, setter, entries } = open(texts)
    expect(now('A')).toMatchObject({ amount: money(7) })
    expect(setter('A', 'amount')).toBe(id('one'))
    expect(entries.get(id('A'))!.changes.map(({ isThere }) => isThere)).toEqual([true, false])
    expect(open([...texts, ['back', putback('two', 14)]]).now('A')).toMatchObject({
      amount: money(8),
    })
  })

  test('can empty a part, and a later one can fill it', () => {
    const emptied: Texts = [A, ['one', correct('A', { note: null }, 11)]]
    expect(open(emptied).now('A')).toHaveProperty('note', undefined)
    expect(open(emptied).setter('A', 'note')).toBe(id('one'))
    const filled = open([...emptied, ['two', correct('A', { note: 'new' }, 12)]])
    expect(filled.now('A')).toHaveProperty('note', 'new')
  })

  test('to a word that this version does not know leaves the part unknown', () => {
    const { now, setter } = open([['one', correct('cash', { type: 'credit' }, 11)]])
    expect(now('cash')).toMatchObject({ balance: money(900), name: 'Cash', type: undefined })
    expect(setter('cash', 'type')).toBe(id('one'))
  })

  test('to a category that leads nowhere leaves the entry in none', () => {
    const typed = ['A', spend(10, { category: id('cakes') })] as const
    expect(open([typed]).now('A')).toMatchObject({ category: id('cakes') })
    const moved = open([typed, ['one', correct('A', { category: id('gone') }, 11)]])
    expect(moved.now('A')).toHaveProperty('category', undefined)
  })

  test('of a part that is not known, whatever its name, changes nothing and stays in the history', () => {
    for (const part of ['__proto__', 'constructor', 'later']) {
      const set = JSON.parse(`{"amount":${JSON.stringify(money(7))},"${part}":{"minor":1}}`)
      const { now, entries } = open([A, ['one', correct('A', set, 11)]])
      const wanted = { ...JSON.parse(A[1]).body, amount: money(7) }
      expect(now('A')).toEqual(wanted)
      expect(Object.getPrototypeOf(now('A'))).toBe(Object.prototype)
      expect(Object.hasOwn(now('A')!, part)).toBe(false)
      const { changes } = entries.get(id('A'))!
      expect(changes.map(({ was }) => was)).toEqual([undefined, undefined])
      expect(changes.map((one) => one.part).toSorted()).toEqual(['amount', part].toSorted())
    }
  })

  test.each<[string, string, unknown, unknown]>([
    ['a part that is not known', 'later', 'first', 'next'],
    ['a part named __proto__', '__proto__', { minor: 1 }, { minor: 2 }],
    ['a part named constructor', 'constructor', 'first', 'next'],
    ['a word that is not known', 'type', 'credit', 'loan'],
    ['a part that is known', 'name', 'first', 'next'],
  ])(
    'is named as what set a part, and the entry itself once it is taken out: %s',
    (_, part, first, next) => {
      // Of a part that stands there twice, the later one is read
      const known = JSON.stringify({ balance: money(5), name: 'A', type: 'hand' }).slice(0, -1)
      const body = JSON.parse(`${known},"${part}":${JSON.stringify(first)}}`)
      const typed = ['A', write('account', body, 10)] as const
      const set = JSON.parse(`{"${part}":${JSON.stringify(next)}}`)
      const fix = ['fix', correct('A', set, 11)] as const
      const cut = ['cut', remove(['fix'], 12)] as const
      const setters = [[typed], [typed, fix], [typed, fix, cut]].map((texts) =>
        open(texts).setter('A', part),
      )
      expect(setters).toEqual([id('A'), id('fix'), id('A')])
      // What is not known is still left out of what the part holds
      const holds = open([typed, fix]).now('A')!
      const held = Object.hasOwn(holds, part) ? holds[part as never] : undefined
      expect(held).toBe(part === 'name' ? next : undefined)
    },
  )

  test('is named for a part that it empties, and nobody for one that was never set', () => {
    for (const part of ['note', 'later', '__proto__', 'constructor']) {
      expect(open([['A', spend(10)]]).setter('A', part)).toBeUndefined()
    }
    const emptied: Texts = [A, ['one', correct('A', { note: null, later: null }, 11)]]
    for (const part of ['note', 'later']) expect(open(emptied).setter('A', part)).toBe(id('one'))
    const filled: Texts = [
      ['A', spend(10)],
      ['one', correct('A', { later: 1 }, 11)],
    ]
    expect(open(filled).setter('A', 'later')).toBe(id('one'))
    const back = open([...filled, ['cut', remove(['one'], 12)]])
    expect(back.setter('A', 'later')).toBeUndefined()
  })

  test('of an entry that does not count is not named, and neither is that entry', () => {
    const wrong = ['A', spend(10, { amount: money(-1), later: 1 })] as const
    const { setter } = open([wrong, ['one', correct('A', { later: 2 }, 11)]])
    expect([setter('A', 'later'), setter('gone', 'later')]).toEqual([undefined, undefined])
  })

  test('that cannot be right sets nothing', () => {
    const { now, entries } = open([A, ['one', correct('A', { amount: money(-1), note: 'x' }, 11)]])
    expect(now('A')).toMatchObject({ amount: money(5), note: 'typed' })
    expect(entries.get(id('A'))!.changes).toEqual([])
  })
})

describe('the book itself', () => {
  const main = (currency: string | null, at: number) =>
    write('correct', { of: BOOK, set: { main: currency && id(currency) }, was: {} }, at)

  test('has the main currency that was set last', () => {
    expect(open([]).settings).toEqual({ main: undefined, changes: [] })
    const texts: Texts = [
      ['one', main('peso', 10)],
      ['two', main('yen', 11)],
    ]
    expect(open(texts).settings).toMatchObject({ main: id('yen'), changes: [{}, {}] })
    expect(open([...texts, ['cut', remove(['two'], 12)]]).settings.main).toBe(id('peso'))
    expect(open([...texts, ['none', main(null, 12)]]).settings.main).toBeUndefined()
  })

  test('is what a correction means, even if an entry has the same ID', () => {
    const texts: Texts = [
      ['book', spend(10)],
      ['one', main('yen', 11)],
      ['two', write('correct', { of: BOOK, set: { amount: money(9) }, was: {} }, 12)],
    ]
    const { settings, now, entries } = open(texts)
    expect(settings.main).toBe(id('yen'))
    expect(now('book')).toMatchObject({ amount: money(5) })
    expect(entries.get(id('book'))!.changes).toEqual([])
    // A removal has no such rule. It takes out the entry, and leaves the main currency
    const cut = open([...texts, ['cut', remove(['book'], 13)]])
    expect([cut.isThere('book'), cut.settings.main]).toEqual([false, id('yen')])
  })
})

describe('a removal', () => {
  const A = ['A', spend(10)] as const
  const cut = ['cut', remove(['A'], 12)] as const

  test('takes out only what it had seen, and the same thing added again counts', () => {
    expect(left([A, ['B', spend(11)], cut, ['C', spend(13)]])).toBe('B C')
    expect(left([A, ['B', spend(11)], ['cut', remove(['A', 'B'], 12)]])).toBe('')
  })

  test('that had not seen a putback leaves the entry there', () => {
    const back = ['back', putback('A', 13)] as const
    expect(left([A, cut, back])).toBe('A')
    expect(left([A, cut, back, ['again', remove(['A'], 14)]])).toBe('A')
    expect(left([A, cut, back, ['again', remove(['A', 'back'], 14)]])).toBe('')
  })

  test('is undone when it is taken out itself, and so is a putback, however often', () => {
    const texts: [string, string][] = [[...A], ['x0', remove(['A'], 20)]]
    for (let step = 1; step <= 5; step++) {
      texts.push([`x${step}`, remove([`x${step - 1}`], 20 + step)])
      expect(left(texts)).toBe(step % 2 ? 'A' : '')
    }
    const back = ['back', putback('A', 13)] as const
    expect(left([A, cut, back, ['x', remove(['back'], 14)]])).toBe('')
    expect(left([A, cut, back, ['x', remove(['back'], 14)], ['y', putback('back', 15)]])).toBe('A')
  })

  test('brings back an entry as it last stood, with what was corrected in the meantime', () => {
    const late = ['late', correct('A', { amount: money(7) }, 13)] as const
    const { isThere, now } = open([A, cut, late])
    expect([isThere('A'), now('A')]).toMatchObject([false, { amount: money(7) }])
    const back = open([A, cut, late, ['back', putback('A', 14)]])
    expect([back.isThere('A'), back.now('A')]).toMatchObject([true, { amount: money(7) }])
  })

  test('can be looked up by what it took out, also once that was put back', () => {
    const texts: Texts = [A, cut, ['too', remove(['A'], 13)], ['x', remove(['too'], 14)]]
    expect(open(texts).by('A')).toEqual([id('cut')])
    const back = open([...texts, ['back', putback('A', 15)]])
    expect([back.by('A'), back.isOut('A')]).toEqual([[id('cut')], false])
  })

  test('that does not count takes out nothing', () => {
    const wrong = write('remove', { of: id('A'), saw: [id('B')] }, 12)
    expect(left([A, ['B', spend(11)], ['cut', wrong]])).toBe('A B')
    const missing = write('remove', { of: id('A'), saw: [id('A')] }, 12, { must: ['remove.later'] })
    expect(left([A, ['cut', missing]])).toBe('A')
    // It is earlier than what it names, so its writer cannot have seen that
    expect(left([A, ['cut', remove(['A'], 9)]])).toBe('A')
  })

  test('also takes out what does not count, or has not arrived', () => {
    const { isOut } = open([
      ['wrong', spend(10, { amount: money(-1) })],
      ['text', '{}'],
      ['plan', write('plan', {}, 10, { must: ['plan'] })],
      ['cut', remove(['wrong', 'text', 'plan', 'never'], 12)],
    ])
    expect(['wrong', 'text', 'plan', 'never', 'cash'].map(isOut)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
  })

  test('never takes out what settles who may write, except for a mistake in it', () => {
    const device = { device: id('phone'), key: '0'.repeat(64), name: 'Phone', number: 1 }
    const record = (role: string, number = 1) =>
      write('device', { ...device, number, role, version: 1 }, 10)
    const answer = (says: string, more = {}) =>
      write('answer', { about: [id('A')], says }, 11, more)
    const names = ['record', 'wait', 'yes', 'no', 'skip', 'later', 'newer']
    const texts: Texts = [
      A,
      ['record', record('none')],
      ...['wait', 'yes', 'no', 'skip'].map((says) => [says, answer(says)] as const),
      ['later', answer('no', { must: ['answer.later'] })],
      ['newer', '{"form":2}'],
      ['mistake', record('owner', 0)],
      ['mine', answer('mine')],
      ['cut', remove([...names, 'mistake', 'mine'], 12)],
    ]
    const { isOut, isThere } = open(texts)
    expect(names.filter(isOut)).toEqual([])
    expect(['record', 'wait', 'yes', 'no', 'skip'].every(isThere)).toBe(true)
    expect([isOut('mistake'), isOut('mine')]).toEqual([true, true])
  })
})

describe('a double', () => {
  const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((name, at) => [name, spend(10 + at)] as const)

  test.each<[string, string, Texts]>([
    ['goes, and the other stays', 'B', [A!, B!, ['x', double('A', 'B', 20)]]],
    [
      'stays if the other was taken out for it',
      'B',
      [A!, B!, ['x', double('A', 'B', 20)], ['y', double('B', 'A', 21)]],
    ],
    [
      'of three in a circle: one stays',
      'C',
      [
        A!,
        B!,
        C!,
        ['x', double('A', 'B', 20)],
        ['y', double('B', 'C', 21)],
        ['z', double('C', 'A', 22)],
      ],
    ],
    [
      'follows to what stayed for the other, if that was taken out first',
      'C',
      [A!, B!, C!, ['x', double('B', 'C', 20)], ['y', double('A', 'B', 21)]],
    ],
    [
      'counts again if the one that stayed is removed by someone who did not know of it',
      'A',
      [A!, B!, ['x', double('A', 'B', 20)], ['y', remove(['B'], 21)]],
    ],
    [
      'goes with the other for someone who knew of both',
      '',
      [A!, B!, ['x', double('A', 'B', 20)], ['y', remove(['B', 'A'], 21)]],
    ],
    [
      'stays if the other was taken out for no other',
      'A',
      [A!, B!, ['x', remove(['B'], 20)], ['y', double('A', 'B', 21)]],
    ],
    ['stays if it is named as its own', 'A', [A!, ['x', double('A', 'A', 20)]]],
    ['stays if the other never arrived', 'A', [A!, ['x', double('A', 'B', 20)]]],
    ['stays if the other is no purchase', 'A', [A!, ['x', double('A', 'cash', 20)]]],
    [
      'stays if the other cannot be right',
      'A',
      [A!, ['B', spend(11, { amount: money(-1) })], ['x', double('A', 'B', 20)]],
    ],
    [
      'is there again if the removal is taken out',
      'A B',
      [A!, B!, ['x', double('A', 'B', 20)], ['y', remove(['x'], 21)]],
    ],
    [
      'that was put back is there, unless a later one had seen that',
      'A B',
      [A!, B!, ['x', double('A', 'B', 20)], ['p', putback('A', 21)], ['y', double('A', 'B', 22)]],
    ],
    [
      'that was put back goes with its putback',
      'B',
      [
        A!,
        B!,
        ['x', double('A', 'B', 20)],
        ['p', putback('A', 21)],
        ['y', double('A', 'B', 22, ['p'])],
      ],
    ],
    [
      'finds the one that stays by any of several ways',
      'D',
      [
        A!,
        B!,
        C!,
        D!,
        ['v', double('B', 'D', 20)],
        ['w', double('B', 'C', 21)],
        ['x', remove(['C'], 22)],
        ['y', double('A', 'B', 23)],
      ],
    ],
    [
      // The plain removal is one of those that took B out, and leads to nothing. That must not end the search
      'finds it beside a removal that names none',
      'D',
      [
        A!,
        B!,
        D!,
        ['v', double('B', 'D', 20)],
        ['x', remove(['B'], 21)],
        ['y', double('A', 'B', 22)],
      ],
    ],
  ])('%s', (_, wanted, texts) => {
    expect(left(texts)).toBe(wanted)
    expect(left(texts.toReversed())).toBe(wanted)
  })

  test('never leaves nothing, whatever is taken out for what', async () => {
    const pair = fc.tuple(fc.nat(4), fc.nat(4), fc.nat(3))
    await fc.assert(
      fc.property(fc.array(pair, { maxLength: 12 }), (pairs) => {
        const names = ['A', 'B', 'C', 'D', 'E']
        const texts: Texts = [
          ...names.map((name) => [name, spend(10)] as const),
          ...pairs.map(
            ([of, stays, at], n) => [`x${n}`, double(names[of]!, names[stays]!, 20 + at)] as const,
          ),
        ]
        expect(left(texts, names.join(' '))).not.toBe('')
      }),
    )
  })
})

// GitHub's computers took more than six times as long as a Mac for these, and that differs from run to run
const SLOW = { timeout: 60_000 }

describe('many doubles', () => {
  /**
   * The slow way, as rules 3 and 4 of decision 0001 say it: for each double, in the order, every way is looked at
   * again. Without the doubles, removedIn() says what was taken out before the first of them.
   */
  const slowly = (checked: ReadonlyMap<EntryId, Checked>) => {
    const doubles = new Map<EntryId, { of: EntryId; saw: EntryId[]; stays: EntryId }>()
    const putbacks: [EntryId, EntryId][] = []
    for (const [name, one] of checked) {
      if (one.state !== 'counts') continue
      const { kind: what, body } = one.entry
      if (what === 'putback') putbacks.push([name, body.of])
      if (what === 'remove' && body.stays) doubles.set(name, { ...body, stays: body.stays })
    }
    const before = removedIn(new Map([...checked].filter(([name]) => !doubles.has(name))))
    const out = new Set(before.out)
    const by = new Map([...before.by].map(([name, removals]) => [name, [...removals]]))
    /** All that stay for one, by any way */
    const leftFor = (name: EntryId, passed: EntryId[] = []): EntryId[] => {
      const one = checked.get(name)
      const isLog = one?.state === 'counts' && ['expense', 'income'].includes(one.entry.kind)
      if (!isLog || passed.includes(name)) return []
      if (!out.has(name)) return [name]
      const ways = by.get(name)!.flatMap((removal) => doubles.get(removal)?.stays ?? [])
      return ways.flatMap((way) => leftFor(way, [...passed, name]))
    }
    let elsewhere = 0
    let odd = 0
    for (const [name, { of, saw, stays }] of doubles) {
      const left = leftFor(stays)
      if (out.has(name) || left.every((one) => one === of)) continue
      // The first way leads to what goes itself, and another one does not
      if (left[0] === of) elsewhere++
      if (checked.get(of)?.state !== 'counts') odd++
      for (const one of saw) by.set(one, [...(by.get(one) ?? []), name])
      for (const one of saw.toSorted((a, b) => Number(a === of) - Number(b === of))) {
        const isBack = putbacks.some(([putback, back]) => back === one && !out.has(putback))
        // No removal takes out what has a higher form
        if (!isBack && checked.get(one)?.state !== 'newer') out.add(one)
      }
    }
    return { out, by, elsewhere, odd }
  }

  /** What a removal can name besides an expense that counts. One of them is held, and one never arrives */
  const typed = { account: id('cash'), amount: money(5), day: '2027-01-11' }
  const ODD: Texts = [
    ['wrong', spend(10, { amount: money(-1) })],
    ['text', '{"a":'],
    ['newer', '{"form":2}'],
    ['missing', write('expense', typed, 10, { must: ['later'] })],
    ['plan', write('made/plan', {}, 10)],
    ['held', spend(10)],
  ]
  const held = new Set([id('held')])

  test(
    'are taken out for one that stays as the slow way finds it, whatever they name',
    SLOW,
    async () => {
      const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
      const all = [
        ...names,
        ...names,
        ...names,
        ...names,
        'never',
        'cash',
        ...ODD.map(([name]) => name),
      ]
      const logs = names.map((name) => [name, spend(10)] as const)
      // The same in every history, so they are read once
      const same = read([...BASE, ...ODD, ...logs])
      // Without a bias, because small numbers would all pick the same few
      const step = fc.record({
        what: fc.constantFrom(...Array<'double'>(12).fill('double'), 'putback', 'remove', 'undo'),
        of: fc.noBias(fc.constantFrom(...all)),
        stays: fc.noBias(fc.constantFrom(...all)),
        any: fc.noBias(fc.nat(999)),
      })
      const seen = { out: 0, back: 0, elsewhere: 0, odd: 0 }
      await fc.assert(
        fc.property(fc.array(step, { minLength: 25, maxLength: 45 }), (steps) => {
          const texts: (readonly [string, string])[] = [...logs]
          const putbacks: [name: string, of: string][] = []
          steps.forEach(({ what, of, stays, any }, n) => {
            const own = putbacks.filter(([, back], one) => back === of && (any >> one) % 4)
            const made = {
              double: () => remove([of, ...own.map(([one]) => one)], 20 + n, { stays: id(stays) }),
              putback: () => putback(of, 20 + n),
              remove: () => remove(of === stays ? [of] : [of, stays], 20 + n),
              // Takes out any entry so far, a double or a putback included
              undo: () => remove([texts[any % texts.length]![0]], 20 + n),
            }[what]()
            if (what === 'putback') putbacks.push([`${n}`, of])
            texts.push([`${n}`, made])
          })
          const readings = new Map([...same, ...read(texts.slice(logs.length))])
          const { removed, checked } = merge(readings, BOOK, features, held)
          const { out, by, elsewhere, odd } = slowly(checked as ReadonlyMap<EntryId, Checked>)
          expect(removed).toEqual({ out, by })
          seen.out += out.size
          seen.back += by.size - out.size
          seen.elsewhere += elsewhere
          seen.odd += odd
        }),
        { numRuns: 1000 },
      )
      expect(Math.min(...Object.values(seen))).toBeGreaterThan(25)
    },
  )

  test.each(['never', 'wrong', 'text', 'newer', 'missing', 'held'])(
    'never go by way of what is no expense that counts: %s',
    (name) => {
      const [B, C] = [['B', spend(11)] as const, ['C', spend(12)] as const]
      const x = ['x', double(name, 'B', 20)] as const
      const readings = read([...BASE, ...ODD, B, C, x, ['y', double('C', name, 21)]])
      const { entries, removed } = merge(readings, BOOK, features, held)
      // The first removal is in effect, and the second one has nothing that stays for C
      expect(removed.by).toEqual(new Map([[id(name), [id('x')]]]))
      expect(['B', 'C'].map((one) => entries.get(id(one))!.isThere)).toEqual([true, true])
    },
  )

  test('can still go for each other, once the one that stayed goes itself', () => {
    const logs = ['A', 'B', 'C'].map((name) => [name, spend(10)] as const)
    // What stayed for A is B, and then C as well. B goes for A by way of C, and nothing is left for C
    const texts: Texts = [
      ...logs,
      ['x', double('A', 'B', 20)],
      ['y', double('A', 'C', 21)],
      ['z', double('B', 'A', 22)],
    ]
    expect(left(texts)).toBe('C')
    expect(left([...texts, ['last', double('C', 'A', 23)]])).toBe('C')
  })

  test.each<[string, (at: number) => [number, number]]>([
    ['each for the one before it', (at) => [at + 1, at]],
    // First each for the one after it, and then as many others for the first, from where the last is far away
    ['most for the far end', (at) => (at < 10_000 ? [at, at + 1] : [at + 1, 0])],
  ])('in a long chain take no time, %s', SLOW, (_, pairOf) => {
    const names = Array.from({ length: 20_001 }, (__, at) => `log ${at}`)
    // They all have the same text, so it is read once
    const log = readEntry(spend(10), features)
    const logs = names.map((name) => [id(name), log] as const)
    const fastest = (pair: typeof pairOf) => {
      const doubles = names.slice(1).map((___, at) => {
        const [of, stays] = pair(at)
        return [`x ${at}`, double(names[of]!, names[stays]!, 11 + at)] as const
      })
      const readings = new Map([...read(BASE), ...logs, ...read(doubles)])
      // A busy computer can pause once. A slow search takes just as long each time
      const times = Array.from({ length: 3 }, () => {
        const start = performance.now()
        const { removed } = merge(readings, BOOK, features)
        const elapsed = performance.now() - start
        expect(removed.out.size).toBe(20_000)
        return elapsed
      })
      return Math.min(...times)
    }
    // As many doubles without a chain, all for the first one, show how fast this computer is
    const plain = fastest((at) => [at + 1, 0])
    const chain = fastest(pairOf)
    // A slow lookup can hold up both books alike
    expect(chain).toBeLessThan(2000)
    // About the same. Looking at much of the chain for each of them takes about 20 times as long, or far longer
    expect(chain / plain).toBeLessThan(8)
  })
})

describe('a feature that was switched off', () => {
  const sub = (name: string, at: number, parent = 'cakes') =>
    [name, write('made/group', { for: 'spending', name, parent: id(parent) }, at)] as const
  const state = (texts: Texts, name: string) => open(texts).checked.get(id(name))?.state

  test('stops all that came before it is switched on again, and nothing that comes after', () => {
    const texts: Texts = [sub('a', 10), ['off', turn(false, 11)], sub('b', 12)]
    expect(['cakes', 'a', 'b'].map((name) => state(texts, name))).toEqual(Array(3).fill('stopped'))
    const on: Texts = [...texts, ['on', turn(true, 13)], sub('c', 14, 'gone')]
    expect(['cakes', 'a', 'b', 'c'].map((name) => state(on, name))).toEqual([
      'stopped',
      'stopped',
      'stopped',
      'counts',
    ])
    // Switched on twice, it starts afresh with the first
    expect(state([...on, ['twice', turn(true, 15)]], 'c')).toBe('counts')
    expect(state([...on, ['again', turn(false, 15)]], 'c')).toBe('stopped')
    // One that only says “true” stops nothing
    expect(state([['on', turn(true, 13)]], 'cakes')).toBe('counts')
    for (const undo of [remove(['off'], 20), remove(['off', 'on'], 20)]) {
      expect(state([...on, ['cut', undo]], 'a')).toBe('counts')
    }
  })

  test('takes its categories out of the entries of the core, which count on', () => {
    const typed = ['A', spend(10, { category: id('cakes') })] as const
    const off = ['off', turn(false, 11)] as const
    expect(open([typed]).now('A')).toMatchObject({ category: id('cakes') })
    expect(open([typed, off]).now('A')).toHaveProperty('category', undefined)
    expect(open([typed, off]).isThere('A')).toBe(true)
    expect(state([['off', turn(false, 11, ['expense', 'other'])], typed], 'A')).toBe('counts')
  })

  test('is not judged any more: nothing of it is wrong, missing or corrected', () => {
    const off = ['off', turn(false, 20)] as const
    const texts: Texts = [
      ['wrong', write('made/group', { for: 'spending' }, 10)],
      ['missing', write('made/later', {}, 10, { must: ['made/later'] })],
      ['one', correct('cakes', { name: 5 }, 11)],
    ]
    const names = ['wrong', 'missing', 'one']
    expect(names.map((name) => state(texts, name))).toEqual(['wrong', 'missing', 'wrong'])
    expect(names.map((name) => state([...texts, off], name))).toEqual([
      'stopped',
      'stopped',
      'counts',
    ])
  })

  test('stops nothing without a place in the order, because that is neither earlier nor later', () => {
    const lost = ['lost', write('made/group', {}, 10, { written: {} })] as const
    expect(state([lost, ['off', turn(false, 20)]], 'lost')).toBe('wrong')
  })

  test('still has a place in the order, so nothing may name what is later', () => {
    const texts: Texts = [['A', spend(4, { category: id('cakes') })]]
    expect(state(texts, 'A')).toBe('wrong')
    expect(state([...texts, ['off', turn(false, 20)]], 'A')).toBe('wrong')
  })
})

test('what waits or was refused is as if it had not arrived', () => {
  const texts: Texts = [
    ['A', spend(10, { category: id('cakes') })],
    ['fix', correct('A', { amount: money(7) }, 11)],
    ['cut', remove(['A'], 12)],
    ['off', turn(false, 13)],
  ]
  const all = ['A', 'fix', 'cut', 'off', 'cash', 'cakes', 'peso']
  for (const held of [['cut', 'off'], ['fix'], ['cut'], ['off'], ['cash'], ['cakes'], ['A'], all]) {
    const without = [...BASE, ...texts].filter(([name]) => !held.includes(name))
    const { entries, settings, checked, removed } = open(texts, held)
    expect({ entries, settings, checked, removed }).toEqual(merge(read(without), BOOK, features))
  }
  const { isThere, now } = open(texts, ['cut', 'off'])
  expect([isThere('A'), now('A')]).toMatchObject([true, { amount: money(7) }])
})

test('any order of arrival gives the same, and changes nothing that was read', async () => {
  // Each step names some of those before it. Two steps often have the same time, and then the IDs decide
  const step = fc.record({
    kind: fc.constantFrom(
      'spend',
      'correct',
      'remove',
      'double',
      'putback',
      'turn',
      'group',
      'main',
    ),
    at: fc.nat(2),
    of: fc.nat(),
    other: fc.nat(),
    minor: fc.integer({ min: -1, max: 9 }),
  })
  const history = fc.array(step, { maxLength: 25 }).map((steps) => {
    const texts: [string, string][] = [['book', spend(6)]]
    let now = 10
    steps.forEach(({ kind: what, at, of, other, minor }, n) => {
      now += at
      const names = [...BASE, ...texts].map(([name]) => name)
      const one = names[of % names.length]!
      const two = names[other % names.length]!
      const made = {
        spend: () => spend(now, { amount: money(minor), category: id(one) }),
        correct: () => correct(one, { amount: money(minor), category: id(two) }, now),
        remove: () => remove(one === two ? [one] : [one, two], now),
        double: () => double(one, two, now),
        putback: () => putback(one, now),
        turn: () => turn(minor > 4, now),
        group: () => write('made/group', { for: 'income', name: 'G', parent: id(one) }, now),
        main: () => write('correct', { of: BOOK, set: { main: id(two) }, was: {} }, now),
      }[what]()
      texts.push([`${String.fromCharCode(97 + (other % 26))}${n}`, made])
    })
    return [...BASE, ...texts]
  })
  const arrivals = history.chain((texts) =>
    fc.tuple(fc.constant(texts), fc.shuffledSubarray(texts, { minLength: texts.length })),
  )
  const inOrder = (texts: Texts) => {
    const readings = read(texts)
    const journal = merge(readings, BOOK, features)
    expect(readings).toEqual(read(texts))
    return { ...journal, entries: [...journal.entries] }
  }
  await fc.assert(
    fc.property(arrivals, ([texts, mixed]) => {
      expect(inOrder(mixed)).toEqual(inOrder(texts))
    }),
    { numRuns: 300 },
  )
})
