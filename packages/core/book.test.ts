import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'

import { checkBook, type Checked } from './book.ts'
import { readEntry } from './entry.ts'
import type { BookId, EntryId } from './id.ts'
import { canonical } from './json.ts'
import { entryOf, kind, list, oneOf, text } from './shapes.ts'
import { TEN } from './testing/ten.ts'

type Parts = Record<string, unknown>
// What the core calls a category is here of a made-up feature, whose name the core cannot know
const features = {
  'made/group': kind(
    z.object({
      for: oneOf('spending', 'income'),
      name: text(200),
      near: list(entryOf('category')).optional(),
      parent: entryOf('category').optional(),
    }),
    ['name', 'near', 'parent'],
    'category',
  ),
  // It calls its own kind like one of the core, which must not make it one
  'made/up': kind(z.object({}), [], 'account'),
}

const BOOK = 'b0'.repeat(16) as BookId
const id = (sign: string) => sign.repeat(32)
const [PESO, YEN, CASH, BANK] = [id('1'), id('2'), id('3'), id('4')]
const [SAFE, CAKES, GONE] = [id('5'), id('6'), id('f')]
const [X, Y, Z] = [id('a'), id('c'), id('d')]
const T = 1799582400000
const money = (minor: number, currency = PESO) => ({ currency, minor })

/** The text of an entry. The higher its `at`, the later it is */
const write = (kind: string, body: unknown, at: number, more: Parts = {}) => {
  const written = { at: T + at, clock: T, number: 1, offset: 480, tick: 0, zone: 'Asia/Manila' }
  return canonical({ body, by: id('e'), form: 1, kind, written, ...more })
}
const BASE: Record<string, string> = {
  [PESO]: write('currency', { code: 'PHP', decimals: 2, symbol: '₱' }, 1),
  [YEN]: write('currency', { code: 'JPY', decimals: 0, symbol: '¥' }, 2),
  [CASH]: write('account', { balance: money(5), name: 'Cash', type: 'hand' }, 3),
  [BANK]: write('account', { balance: money(5), name: 'Bank', type: 'debit' }, 4),
  [SAFE]: write('account', { balance: money(5, YEN), name: 'Safe', type: 'hand' }, 5),
  [CAKES]: write('made/group', { for: 'spending', name: 'Cakes' }, 6),
}
const readOne = (text: string) => readEntry(text, features)
const check = (texts: readonly (readonly [string, string])[], read = readOne) => {
  const readings = new Map(texts.map(([one, text]) => [one as EntryId, read(text)] as const))
  return checkBook(readings, BOOK, features) as Map<string, Checked<typeof features>>
}
/** What one entry is in a book with the base and with others. Undefined takes one out of it */
const inBook = (one: string, text: string, others: Record<string, string | undefined> = {}) => {
  const texts = { ...BASE, ...others, [one]: text }
  const there = Object.entries(texts).filter((held): held is [string, string] => !!held[1])
  return check(there).get(one)!
}
const counts = { state: 'counts' }
const wrong = (line: string) => ({ state: 'wrong', line })

const spend = { account: CASH, amount: money(5), day: '2027-01-11' }
const move = { amount: money(5), day: '2027-01-11', from: CASH, to: BANK }
const count = { account: CASH, amount: money(5), before: CASH, gap: 'other', knew: [] }
const expense = (parts: Parts = {}, at = 10) => write('expense', { ...spend, ...parts }, at)
const transfer = (parts: Parts = {}, at = 10) => write('transfer', { ...move, ...parts }, at)
const counted = (parts: Parts = {}, at = 10) => write('count', { ...count, ...parts }, at)
const correct = (of: string, set: unknown, was = {}, at = 20) =>
  write('correct', { of, set, was }, at)
/** With an own part of any name, `__proto__` included, which an object written in code cannot have */
const named = (part: string, held: unknown) =>
  JSON.parse(`{${JSON.stringify(part)}:${JSON.stringify(held)}}`) as Parts

describe('the ten entries of the decision record', () => {
  const texts = Object.fromEntries(Object.values(TEN).map((one) => [one.id, one.text]))
  test('all count, and say what they said', () => {
    // The category is of a kind that nobody handed in here, so the expense has none
    const { [TEN.cakes.id]: cakes, ...others } = texts
    const checked = check(Object.entries(texts))
    for (const [one, text] of Object.entries(others)) {
      const entry = JSON.parse(text) as { body: Parts }
      if (one === TEN.snack.id) delete entry.body.category
      expect(checked.get(one)).toMatchObject({ ...counts, text, entry })
    }
    expect(checked.get(TEN.cakes.id)).toEqual({ ...readEntry(cakes!, {}) })
    expect(checked.get(TEN.snack.id)).not.toHaveProperty('entry.body.category', TEN.cakes.id)
  })
})

describe('an account and a currency', () => {
  const inDollars = money(5, GONE)
  test.each<[string, string]>([
    ['the account of an expense', expense({ account: GONE })],
    ['the account of an income', write('income', { ...spend, account: GONE }, 10)],
    ['the currency of an expense', expense({ amount: inDollars })],
    ['where a transfer comes from', transfer({ from: GONE })],
    ['where a transfer goes to', transfer({ to: GONE })],
    ['the currency of a transfer', transfer({ amount: inDollars, fee: { amount: inDollars } })],
    ['the account of a count', counted({ account: GONE })],
    ['the currency of a count', counted({ amount: inDollars })],
    [
      'the currency of an account',
      write('account', { balance: inDollars, name: 'A', type: 'hand' }, 10),
    ],
  ])('have to be there: %s', (_, text) => {
    expect(inBook(X, text)).toMatchObject({ ...wrong('absent'), text })
  })

  test('that arrive later let every entry count that needs them', () => {
    for (const missing of [PESO, CASH]) {
      expect(inBook(X, expense(), { [missing]: undefined })).toMatchObject(wrong('absent'))
      expect(inBook(X, expense())).toMatchObject(counts)
    }
    // Without the yen, the safe does not count, and so neither does what is in it
    const held = expense({ account: SAFE })
    expect(inBook(X, held, { [YEN]: undefined })).toMatchObject(wrong('absent'))
  })

  test.each<[string, string]>([
    [
      'that cannot be right',
      write('account', { balance: money(1e15), name: 'A', type: 'hand' }, 7),
    ],
    [
      'with something in `must`',
      write('account', { balance: money(5), name: 'A', type: 'hand' }, 7, { must: ['plan'] }),
    ],
    ['of a higher form', '{"form":2}'],
    ['of another kind', expense({}, 7)],
    ['of a kind that is not known', write('plan', {}, 7)],
    ['of a feature that calls it so', write('made/up', {}, 7)],
  ])('are not there if it is one %s', (_, text) => {
    expect(inBook(X, expense({ account: Y }), { [Y]: text })).toMatchObject(wrong('absent'))
  })

  test('are no book, and no currency in place of an account', () => {
    for (const other of [BOOK, PESO]) {
      expect(inBook(X, expense({ account: other }))).toMatchObject(wrong('absent'))
    }
    for (const other of [BOOK, CASH]) {
      expect(inBook(X, expense({ amount: money(5, other) }))).toMatchObject(wrong('absent'))
    }
  })

  test('that were taken out are still there', () => {
    const removal = write('remove', { of: CASH, saw: [CASH] }, 8)
    expect(inBook(X, expense(), { [Y]: removal })).toMatchObject(counts)
  })

  test('in two currencies do not make an expense or a transfer wrong, because a correction can', () => {
    expect(inBook(X, expense({ account: SAFE }))).toMatchObject(counts)
    expect(inBook(X, transfer({ to: SAFE }))).toMatchObject(counts)
  })

  test('of a count have one currency', () => {
    expect(inBook(X, counted({ amount: money(5, YEN) }))).toMatchObject(wrong('count'))
    expect(inBook(X, counted({ account: SAFE, amount: money(5, YEN) }))).toMatchObject(counts)
  })
})

describe('a name of something later', () => {
  // Every part of each kind that names an entry
  const bodies: [string, string, (one: string) => unknown][] = [
    ['account', 'balance', (one) => ({ balance: money(5, one), name: 'A', type: 'hand' })],
    ['expense', 'account', (account) => ({ ...spend, account })],
    ['expense', 'amount', (one) => ({ ...spend, amount: money(5, one) })],
    ['expense', 'category', (category) => ({ ...spend, category })],
    ['expense', 'alike', (one) => ({ ...spend, alike: [one] })],
    ['income', 'category', (category) => ({ ...spend, category })],
    ['transfer', 'from', (from) => ({ ...move, from })],
    ['transfer', 'to', (to) => ({ ...move, to })],
    ['transfer', 'fee', (category) => ({ ...move, fee: { amount: money(5), category } })],
    ['transfer', 'alike', (one) => ({ ...move, alike: [one] })],
    ['count', 'account', (account) => ({ ...count, account })],
    ['count', 'before', (before) => ({ ...count, before })],
    ['count', 'knew', (one) => ({ ...count, knew: [one] })],
    ['correct', 'of', (of) => ({ of, set: {}, was: {} })],
    ['correct', 'was', (one) => ({ of: GONE, set: {}, was: { day: one } })],
    [
      'correct',
      'was, for __proto__',
      (one) => ({ of: GONE, set: {}, was: named('__proto__', one) }),
    ],
    ['correct', 'main', (main) => ({ of: BOOK, set: { main }, was: {} })],
    ['remove', 'of', (of) => ({ of, saw: [of] })],
    ['remove', 'saw', (one) => ({ of: PESO, saw: [PESO, one] })],
    ['remove', 'fixes', (one) => ({ fixes: [one], of: PESO, saw: [PESO] })],
    ['remove', 'stays', (stays) => ({ of: GONE, saw: [GONE], stays })],
    ['putback', 'of', (of) => ({ of })],
    ['answer', 'about', (one) => ({ about: [one], says: 'two' })],
    ['answer', 'day', (day) => ({ about: [PESO], day, says: 'before' })],
    ['made/group', 'parent', (parent) => ({ for: 'spending', name: 'A', parent })],
    ['made/group', 'near', (one) => ({ for: 'spending', name: 'A', near: [one] })],
  ]
  test.each(bodies)('cannot be right: %s, %s', (kind, _, body) => {
    const reading = inBook(X, write(kind, body(Y), 10), { [Y]: expense({}, 11) })
    expect(reading).toMatchObject(wrong('later'))
    // Nor can the entry name itself, which “later” alone would let through
    expect(inBook(X, write(kind, body(X), 10))).toMatchObject(wrong('later'))
    // The same one, had it been earlier
    const earlier = inBook(X, write(kind, body(Y), 10), { [Y]: expense({}, 9) })
    expect(earlier).not.toMatchObject(wrong('later'))
  })

  const names = (other: string, at = 10) => inBook(X, expense({ alike: [Y] }, at), { [Y]: other })
  test('goes by `at`, then by `tick`, then by the ID', () => {
    const written = { clock: T, number: 1, offset: 480, zone: 'Asia/Manila' }
    const at = (tick: number) =>
      expense({}, 0).replace(
        /"written":.*/,
        `"written":${canonical({ ...written, at: T + 10, tick })}}`,
      )
    expect(names(at(1))).toMatchObject(wrong('later'))
    // Y is the greater ID
    expect(names(at(0))).toMatchObject(wrong('later'))
    expect(inBook(Y, expense({ alike: [X] }), { [X]: at(0) })).toMatchObject(counts)
    expect(names(at(0), 11)).toMatchObject(counts)
  })

  test('is one whether that entry counts or not, as long as it has a place in the order', () => {
    for (const other of [
      expense({ day: 'x' }, 11),
      expense({ account: GONE }, 11),
      write('plan', {}, 11),
      write('expense', spend, 11, { must: ['plan'] }),
    ]) {
      expect(names(other)).toMatchObject(wrong('later'))
    }
    for (const other of [
      expense({}, 11).replace(':', ': '),
      expense({}, 11).replace('"form":1', '"form":2'),
      write('expense', spend, 11, { form: 0 }),
      write('expense', spend, 11, { written: { at: T + 11 } }),
    ]) {
      expect(names(other)).toMatchObject(counts)
    }
  })

  test('is not judged before that entry has arrived', () => {
    expect(inBook(X, expense({ alike: [Y] }))).toMatchObject(counts)
  })

  test('is all that matters where the record asks for no more, whatever the name leads to', () => {
    for (const other of [undefined, counted({}, 9), write('plan', {}, 9), BASE[CASH]]) {
      for (const text of [
        counted({ before: Y, knew: [Y] }),
        transfer({ alike: [Y] }),
        write('remove', { fixes: [Y], of: Y, saw: [Y] }, 10),
        write('remove', { of: GONE, saw: [GONE], stays: Y }, 10),
        write('putback', { of: Y }, 10),
        write('answer', { about: [Y], day: Y, says: 'before' }, 10),
      ]) {
        expect(inBook(X, text, { [Y]: other })).toMatchObject({
          ...counts,
          entry: JSON.parse(text) as Parts,
        })
      }
    }
  })

  test('may stand in a `wait`, `yes`, `no` or `skip`, but even there nothing names itself', () => {
    const answer = (says: string, one: string) =>
      inBook(X, write('answer', { about: [one], day: one, says }, 10), { [Y]: expense({}, 11) })
    for (const says of ['wait', 'yes', 'no', 'skip']) {
      expect(answer(says, Y)).toMatchObject(counts)
      expect(answer(says, X)).toMatchObject(wrong('later'))
    }
    for (const says of ['before', 'after', 'two', 'mine', 'leave', 'maybe']) {
      expect(answer(says, Y)).toMatchObject(wrong('later'))
    }
  })
})

describe('a category', () => {
  const nowhere: [string, Record<string, string>, string?][] = [
    ['has not arrived', {}],
    ['is the book', {}, BOOK],
    ['is an account', {}, CASH],
    ['cannot be right', { [Y]: write('made/group', { for: 'spending', name: '' }, 7) }],
    ['is of a kind that is not known', { [Y]: write('categories/category', {}, 7) }],
  ]
  test.each(nowhere)('that %s is left out, and the entry counts', (_, given, category = Y) => {
    const fee = { amount: money(5), category }
    for (const [text, part, held] of [
      [expense({ category }), 'category', undefined],
      [write('income', { ...spend, category }, 10), 'category', undefined],
      [transfer({ fee }), 'fee', { amount: money(5) }],
      [
        write('made/group', { for: 'spending', name: 'A', parent: category }, 10),
        'parent',
        undefined,
      ],
      [
        write('made/group', { for: 'spending', name: 'A', near: [CAKES, category].toSorted() }, 10),
        'near',
        [CAKES],
      ],
    ] as const) {
      const reading = inBook(X, text, given)
      expect(reading).toMatchObject({ ...counts, text, raw: JSON.parse(text) as Parts })
      expect((reading as { entry: { body: Parts } }).entry.body[part]).toEqual(held)
    }
    // In a correction, null says that there is none from then on
    const other = { [Z]: expense({ category: CAKES }), ...given }
    const set = inBook(X, correct(Z, { category }), other)
    expect(set).toMatchObject({ ...counts, entry: { body: { set: { category: null } } } })
    const inFee = inBook(X, correct(Z, { fee }), { ...given, [Z]: transfer() })
    expect(inFee).toMatchObject(counts)
    expect(inFee).toHaveProperty('entry.body.set.fee', { amount: money(5) })
  })

  test('that exists stays', () => {
    const fee = { amount: money(5), category: CAKES }
    expect(inBook(X, expense({ category: CAKES }))).toHaveProperty('entry.body.category', CAKES)
    expect(inBook(X, transfer({ fee }))).toHaveProperty('entry.body.fee', fee)
    const set = { category: CAKES }
    expect(inBook(X, correct(Y, set), { [Y]: expense() })).toHaveProperty('entry.body.set', set)
  })
})

describe('a correction', () => {
  const EXPENSE = ['account', 'amount', 'category', 'day', 'name', 'note']
  // What the record lets a correction set, and the only parts that it can empty
  const rules: [string, string, Parts, string[], string[]][] = [
    ['currency', PESO, { code: 'A', decimals: 2, symbol: 'A' }, [], []],
    [
      'account',
      CASH,
      { balance: money(9), name: 'A', type: 'debit' },
      ['balance', 'name', 'type'],
      [],
    ],
    [
      'expense',
      expense({ alike: [] }),
      { ...spend, alike: [], category: CAKES, name: 'A', note: 'A' },
      EXPENSE,
      ['category', 'name', 'note'],
    ],
    [
      'income',
      write('income', spend, 10),
      { ...spend, alike: [], category: CAKES, name: 'A', note: 'A' },
      EXPENSE,
      ['category', 'name', 'note'],
    ],
    [
      'transfer',
      transfer(),
      { ...move, alike: [], fee: { amount: money(1) }, note: 'A' },
      ['amount', 'day', 'fee', 'from', 'note', 'to'],
      ['fee', 'note'],
    ],
    ['count', counted(), count, ['amount', 'gap'], []],
    ['correct', correct(CASH, {}, {}, 10), { of: CASH, set: {}, was: {} }, [], []],
    [
      'remove',
      write('remove', { of: CASH, saw: [CASH] }, 10),
      { fixes: [], of: CASH, saw: [CASH], stays: CASH },
      [],
      [],
    ],
    ['putback', write('putback', { of: CASH }, 10), { of: CASH }, [], []],
    [
      'answer',
      write('answer', { about: [CASH], says: 'mine' }, 10),
      { about: [CASH], day: CASH, says: 'two' },
      [],
      [],
    ],
    [
      'device',
      write(
        'device',
        { device: X, key: 'a'.repeat(64), name: 'A', number: 1, role: 'none', version: 1 },
        10,
      ),
      { device: X, key: 'a'.repeat(64), name: 'A', number: 1, role: 'owner', version: 1 },
      [],
      [],
    ],
    [
      'switch',
      write('switch', { features: ['a'], on: true }, 10),
      { features: ['a'], on: true },
      [],
      [],
    ],
    [
      'of a feature',
      CAKES,
      { for: 'income', name: 'A', parent: CAKES },
      ['name', 'parent'],
      ['parent'],
    ],
  ]
  test.each(rules)(
    'of a kind sets and empties only what it can: %s',
    (_, target, parts, can, empties) => {
      const others = target.length === 32 ? {} : { [Y]: target }
      const of = target.length === 32 ? target : Y
      for (const [part, held] of Object.entries(parts)) {
        const set = inBook(X, correct(of, { [part]: held }), others)
        expect(set, part).toMatchObject(can.includes(part) ? counts : wrong('correction'))
        const emptied = inBook(X, correct(of, { [part]: null }), others)
        expect(emptied, part).toMatchObject(empties.includes(part) ? counts : wrong('correction'))
      }
    },
  )

  const fix = (set: Parts, was = {}) => inBook(Z, correct(Y, set, was), { [Y]: expense() })
  test('has each part checked by itself, and one that is wrong is enough', () => {
    for (const [line, set] of [
      ['amount', { amount: money(-1) }],
      ['amount', { amount: money(1e15) }],
      ['day', { day: '2027-02-29' }],
      // Each cake is two characters, as in .length
      ['name', { name: `${'🍰'.repeat(100)}a` }],
      ['part', { account: 'x' }],
      ['part', { amount: 5 }],
      ['part', { day: { length: { toString: 7, valueOf: 7 } } }],
      ['absent', { account: GONE }],
      ['absent', { account: BOOK }],
      ['absent', { amount: money(5, GONE) }],
      ['correction', { alike: [] }],
    ] as const) {
      expect(fix({ note: 'A', ...set }), JSON.stringify(set)).toMatchObject(wrong(line))
    }
    expect(fix({ name: '🍰'.repeat(100) })).toMatchObject(counts)
  })

  test('names the line that stands first in the table', () => {
    expect(fix({ alike: [], account: GONE, day: 'x' })).toMatchObject(wrong('day'))
    expect(fix({ alike: [], account: GONE })).toMatchObject(wrong('absent'))
  })

  test('names something later before any other line, even one that stands above it, in any order of arrival', () => {
    const wrongParts = [
      ...[
        { amount: money(-1) },
        { day: 'x' },
        { name: '' },
        { account: 'x' },
        { alike: [CASH, PESO] },
      ],
      ...[{ account: GONE }, { alike: [] }, { day: null }],
    ]
    const later = expense({}, 30)
    const reasons = (text: string, of: string) => {
      const all = [...Object.entries(BASE), [X, text], [Y, of], [Z, later]] as const
      return [all, all.toReversed()].map((texts) => check(texts as [string, string][]).get(X))
    }
    for (const set of wrongParts) {
      for (const [text, of] of [
        // What it corrects is itself later, and counts
        [correct(Y, set, {}, 5), expense({}, 6)],
        [correct(Y, set, { day: Z }), expense()],
        [correct(Y, { ...set, category: Z }), expense()],
        [correct(Y, set, { day: X }), expense()],
      ] as const) {
        for (const reading of reasons(text, of)) expect(reading).toMatchObject(wrong('later'))
      }
      for (const reading of reasons(correct(Y, set), expense())) {
        expect(reading).toMatchObject({ state: 'wrong' })
        expect(reading).not.toMatchObject(wrong('later'))
      }
    }
    // The name can stand in the very value that is wrong
    const fee = { amount: money(-1), category: Z }
    for (const [text, of] of [
      [correct(Y, { amount: money(-1, Z) }), expense()],
      [correct(Y, { fee }), transfer()],
    ] as const) {
      for (const reading of reasons(text, of)) expect(reading).toMatchObject(wrong('later'))
    }
    // But not under a part of something that is no name
    for (const reading of reasons(correct(Y, { account: { any: Z } }), expense())) {
      expect(reading).toMatchObject(wrong('part'))
    }
  })

  test('finds no name in a value of the wrong kind, in any order of arrival', () => {
    const reasons = (of: string, target: string, set: Parts) => {
      const all = [
        ...Object.entries(BASE),
        [X, correct(of, set)],
        [Y, target],
        [Z, expense({}, 30)],
      ]
      return [all, all.toReversed()].map((texts) => check(texts as [string, string][]).get(X))
    }
    const main = correct(BOOK, { main: null }, {}, 10)
    for (const was of [{ 0: Z }, { amount: 7, day: Z }]) {
      for (const reading of reasons(Y, main, { was })) expect(reading).toMatchObject(wrong('later'))
    }
    for (const was of [[Z], [[Z]], Z]) {
      for (const reading of reasons(Y, main, { was })) expect(reading).toMatchObject(wrong('part'))
    }
    // The same for a single name, a list of names and a value with parts
    for (const set of [
      ...[{ account: [Z] }, { alike: Z }, { alike: { 0: Z } }, { alike: [[Z]] }],
      ...[{ amount: [Z] }, { amount: Z }, { amount: [money(5, Z)] }],
    ]) {
      for (const reading of reasons(Y, expense(), set)) {
        expect(reading, JSON.stringify(set)).toMatchObject(wrong('part'))
      }
    }
  })

  test('may leave parts that only go wrong together', () => {
    expect(fix({ amount: money(5, YEN) })).toMatchObject(counts)
    const both = correct(Y, { from: BANK, fee: { amount: money(1, YEN) } })
    expect(inBook(X, both, { [Y]: transfer() })).toMatchObject(counts)
  })

  test('gives no account and no count another currency', () => {
    const set = { balance: money(7, YEN) }
    expect(inBook(X, correct(CASH, set))).toMatchObject(wrong('correction'))
    expect(inBook(X, correct(SAFE, set))).toMatchObject(counts)
    const other = { [Y]: counted() }
    const amount = money(7, YEN)
    expect(inBook(X, correct(Y, { amount }), other)).toMatchObject(wrong('correction'))
    expect(inBook(X, correct(Y, { amount: money(7) }), other)).toMatchObject(counts)
  })

  test.each(['plan', '__proto__', 'constructor', 'toString', 'correctable'])(
    'passes over a part that is not known, and keeps it: %s',
    (part) => {
      for (const held of [null, 7, { account: GONE }, Z]) {
        const text = correct(Y, { ...named(part, held), note: 'A' })
        const body = `{"of":"${Y}","set":${canonical(named(part, held)).slice(0, -1)},"note":"A"},"was":{}}`
        const whole = canonical({ ...JSON.parse(text), body: JSON.parse(body) })
        const reading = inBook(X, whole, { [Y]: expense() })
        if (reading.state !== 'counts') throw new Error('does not count')
        expect(canonical(reading.entry)).toBe(whole)
      }
    },
  )

  test('passes over a word that is not known, as any other entry does', () => {
    const reading = inBook(X, correct(CASH, { name: 'A', type: 'credit' }))
    expect(reading).toMatchObject({ ...counts, entry: { body: { set: { name: 'A' } } } })
    expect(reading).toHaveProperty('entry.body.set.type', undefined)
    expect(inBook(X, correct(CASH, { type: 7 }))).toMatchObject(wrong('part'))
  })

  test('with nothing to work on is not looked into, but what it names outside `set` is', () => {
    const set = { account: Z, alike: 7, amount: null, day: 'x' }
    for (const other of [
      undefined,
      expense({ account: GONE }),
      '{"form":2}',
      write('plan', {}, 1),
    ]) {
      const reading = (was: Parts) =>
        inBook(X, correct(Y, set, was), { [Y]: other, [Z]: expense({}, 30) })
      expect(reading({})).toMatchObject({ ...counts, entry: { body: { set } } })
      expect(reading({ day: Z })).toMatchObject(wrong('later'))
    }
    expect(inBook(X, correct(Y, set), { [Y]: expense() })).toMatchObject({ state: 'wrong' })
  })

  test('of the book sets the main currency, and nothing else that is known', () => {
    const main = (held: unknown) => inBook(X, correct(BOOK, { main: held, theme: 7 }))
    expect(main(YEN)).toMatchObject({
      ...counts,
      entry: { body: { set: { main: YEN, theme: 7 } } },
    })
    expect(main(null)).toMatchObject(counts)
    for (const other of [GONE, CASH, BOOK]) expect(main(other)).toMatchObject(wrong('absent'))
    for (const other of [7, 'PHP', [YEN]]) expect(main(other)).toMatchObject(wrong('part'))
    for (const later of [YEN, X]) {
      const reading = inBook(X, correct(BOOK, { main: later }, {}, 1))
      expect(reading).toMatchObject(wrong('later'))
    }
    // Only the book has that part
    expect(inBook(X, correct(CASH, { main: 7 }))).toMatchObject(counts)
  })
})

describe('an entry with the ID of the book', () => {
  const others = [
    write('currency', { code: 'A', decimals: 2, symbol: 'A' }, 30),
    write('account', { balance: money(5), name: 'A', type: 'hand' }, 30),
    write('plan', {}, 30),
    write('account', { balance: money(5), name: 'A', type: 'hand' }, 7),
    expense({ day: 'x' }, 30),
  ]
  test('takes nothing from a correction of the book', () => {
    for (const other of others) {
      const main = (held: string) => inBook(X, correct(BOOK, { main: held }), { [BOOK]: other })
      expect(main(YEN)).toMatchObject({
        ...counts,
        entry: { body: { of: BOOK, set: { main: YEN } } },
      })
      expect(main(CASH)).toMatchObject(wrong('absent'))
    }
    // What else it names is still looked at, and there that ID is the one of the entry
    const later = {
      [BOOK]: others[0],
      [Y]: write('currency', { code: 'B', decimals: 2, symbol: 'B' }, 30),
    }
    for (const name of [Y, BOOK, X]) {
      expect(inBook(X, correct(BOOK, { main: name }), later)).toMatchObject(wrong('later'))
      expect(inBook(X, correct(BOOK, {}, { main: name }), later)).toMatchObject(wrong('later'))
    }
  })

  test('can itself be a correction of the book', () => {
    expect(inBook(BOOK, correct(BOOK, { main: YEN }))).toMatchObject(counts)
    expect(inBook(BOOK, correct(BOOK, {}, { main: BOOK }))).toMatchObject(wrong('later'))
  })

  test('is found by its ID wherever else an entry is named', () => {
    const account = { [BOOK]: others[3] }
    expect(inBook(X, expense({ account: BOOK }), account)).toMatchObject(counts)
    const removal = write('remove', { of: BOOK, saw: [BOOK], stays: GONE }, 20)
    expect(inBook(X, removal, account)).toMatchObject(wrong('removal'))
    expect(inBook(X, write('putback', { of: BOOK }, 20), { [BOOK]: others[2] })).toMatchObject(
      wrong('later'),
    )
  })
})

describe('a removal with `stays`', () => {
  const double = (of: string, saw: string[], others = {}) =>
    inBook(X, write('remove', { of, saw: saw.toSorted(), stays: GONE }, 20), others)
  const back = (of: string) => write('putback', { of }, 15)

  test('is of an expense, an income or a transfer', () => {
    for (const text of [expense(), write('income', spend, 10), transfer()]) {
      expect(double(Y, [Y], { [Y]: text })).toMatchObject(counts)
    }
    for (const text of [counted(), back(CASH), write('plan', {}, 10), BASE[CAKES]!, '7', '[]']) {
      expect(double(Y, [Y], { [Y]: text })).toMatchObject(wrong('removal'))
      // Without `stays`, anything can be removed
      const removal = write('remove', { of: Y, saw: [Y] }, 20)
      expect(inBook(X, removal, { [Y]: text })).toMatchObject(counts)
    }
  })

  test('lists nothing but that and what put it back', () => {
    const both = { [Y]: expense(), [Z]: back(Y) }
    expect(double(Y, [Y, Z], both)).toMatchObject(counts)
    expect(double(Y, [Y], both)).toMatchObject(counts)
    expect(double(Y, [Y, Z], { ...both, [Z]: back(CASH) })).toMatchObject(wrong('removal'))
    // A correction has an `of` too, and a body can be anything
    for (const other of [
      expense(),
      correct(Y, {}, {}, 15),
      write('putback', null, 15),
      write('count', 7, 15),
    ]) {
      expect(double(Y, [Y, Z], { ...both, [Z]: other })).toMatchObject(wrong('removal'))
    }
    expect(double(Y, [Y, Z], { ...both, [Z]: write('putback', 7, 15) })).toMatchObject(
      wrong('removal'),
    )
  })

  test('does not judge what has not arrived or cannot be read', () => {
    for (const other of [undefined, '{"form":2}', 'no JSON', `"${'a'.repeat(65_536)}"`]) {
      expect(double(Y, [Y, Z], { [Y]: other, [Z]: other })).toMatchObject(counts)
    }
    expect(double(BOOK, [BOOK])).toMatchObject(counts)
  })

  test('goes by what can be read, even if that cannot be right', () => {
    const twice = (text: string) => text.replace('"kind":', '"kind":"count","kind":')
    expect(double(Y, [Y, Z], { [Y]: twice(expense()), [Z]: twice(back(Y)) })).toMatchObject(counts)
    expect(double(Y, [Y], { [Y]: twice(counted()) })).toMatchObject(wrong('removal'))
  })
})

describe('what readEntry() has settled', () => {
  test('stays as it is', () => {
    for (const text of [
      '7',
      '{"form":2}',
      expense({ day: 'x' }),
      write('plan', {}, 1),
      write('expense', spend, 1, { must: ['plan'] }),
    ]) {
      expect(inBook(X, text)).toEqual(readEntry(text, features))
    }
  })

  test('decides first, so what an entry is wrong by never changes as more arrives', () => {
    const text = transfer({ alike: [Y], to: CASH })
    for (const other of [undefined, expense({}, 11)]) {
      expect(inBook(X, text, { [Y]: other })).toMatchObject(wrong('transfer'))
    }
  })

  test('is not changed by the check, so more can arrive', () => {
    const readings = new Map([[X as EntryId, readEntry(expense({ category: CAKES }), features)]])
    const before = structuredClone(readings)
    expect(checkBook(readings, BOOK, features).get(X as EntryId)).toMatchObject(wrong('absent'))
    expect(readings).toEqual(before)
    for (const [one, text] of Object.entries(BASE))
      readings.set(one as EntryId, readEntry(text, features))
    const reading = checkBook(readings, BOOK, features).get(X as EntryId)
    expect(reading).toMatchObject({ ...counts, entry: { body: { category: CAKES } } })
  })
})

// GitHub's computers took about five times as long as a Mac for this, and that differs from run to run
const SLOW = { timeout: 60_000 }

describe('any order of arrival', () => {
  const pool = '0123456789abcdef'.split('').map(id)
  const one = fc.constantFrom<string>(...pool, BOOK)
  /** One that fits, more often than not */
  const likely = (...ids: string[]) =>
    fc.oneof({ weight: 4, arbitrary: fc.constantFrom(...ids) }, { weight: 1, arbitrary: one })
  const some = fc.uniqueArray(one, { maxLength: 2 }).map((ids) => ids.toSorted())
  const minor = fc.oneof({ weight: 9, arbitrary: fc.constant(5) }, fc.constant(1e15))
  const amount = fc.record({ currency: likely(PESO, YEN), minor })
  const account = likely(CASH, BANK, SAFE)
  const category = fc.option(likely(CAKES), { nil: undefined })
  const logged = { account, amount, category, day: fc.constant('2027-01-11') }
  const name = fc.constantFrom('A', 'B', 'C', '', null)
  const set = fc.record(
    { ...logged, alike: some, balance: amount, name, parent: category },
    { requiredKeys: [] },
  )
  const kinds = {
    currency: fc.constant({ code: 'A', decimals: 2, symbol: 'A' }),
    account: fc.record({ balance: amount, name: fc.constant('A'), type: fc.constant('hand') }),
    expense: fc.record({ ...logged, alike: some }),
    transfer: fc.record({ amount, day: logged.day, from: account, to: account }),
    count: fc.record({ account, amount, before: account, gap: fc.constant('other'), knew: some }),
    correct: fc.record({
      of: fc.oneof(one, fc.constantFrom(...pool.slice(9))),
      set,
      was: fc.record({ day: one }, { requiredKeys: [] }),
    }),
    remove: fc.record({ of: one, stays: fc.option(one, { nil: undefined }) }).chain((held) =>
      fc.record({
        of: fc.constant(held.of),
        saw: some.map((ids) => (ids.includes(held.of) ? ids : [held.of])),
        stays: fc.constant(held.stays),
      }),
    ),
    putback: fc.record({ of: one }),
    answer: fc.record({
      about: some.filter((ids) => ids.length > 0),
      day: one,
      says: fc.constantFrom('two', 'before', 'yes'),
    }),
    'made/group': fc.record({
      for: fc.constant('income'),
      name: fc.constant('A'),
      parent: category,
    }),
  }
  const made = Object.entries(kinds).map(([kind, body]) =>
    fc
      .tuple(body as fc.Arbitrary<unknown>, fc.integer({ min: 4, max: 20 }))
      .map(([held, at]) => write(kind, held, at)),
  )
  // A book that has much of what the others need, so that many of them count
  const book = fc
    .dictionary(fc.constantFrom(...pool.slice(6)), fc.oneof(...made), {
      maxKeys: 10,
      noNullPrototype: true,
    })
    .map((others) => Object.entries({ ...BASE, ...others }))

  /** Nothing in it can change any more, so no check can leave something behind for the next one */
  const frozen = <Held>(held: Held): Held => {
    if (typeof held === 'object' && held !== null) Object.values(held).forEach(frozen)
    return Object.freeze(held)
  }

  test('gives the same answer for every entry', SLOW, async () => {
    // The same in every book, so they are read once. All others are read afresh for each order
    const same = new Map(Object.values(BASE).map((text) => [text, frozen(readOne(text))]))
    const read = (text: string) => same.get(text) ?? readOne(text)
    const orders = book.chain((all) =>
      fc.tuple(
        fc.shuffledSubarray(all, { minLength: all.length }),
        fc.shuffledSubarray(all, { minLength: all.length }),
      ),
    )
    await fc.assert(
      fc.property(orders, ([first, second]) => {
        const [a, b] = [check(first, read), check(second, read)]
        expect(a.size).toBe(first.length)
        for (const [key] of first) expect(a.get(key)).toEqual(b.get(key))
      }),
      { numRuns: 2000 },
    )
  })

  test('and whatever comes, the check does not fail', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(CASH, CAKES, Y, Z, BOOK),
        fc.dictionary(fc.constantFrom(...EVERY), fc.jsonValue()),
        (of, parts) => {
          // Half a character or a fraction has no text, so those fall away here
          let text: string
          try {
            text = correct(of, parts)
          } catch {
            return
          }
          const others = { [Y]: transfer(), [Z]: correct(Y, {}, {}, 15) }
          expect(inBook(X, text, others).text).toBe(text)
        },
      ),
      { numRuns: 2000 },
    )
  })
  const EVERY = [
    'amount',
    'balance',
    'fee',
    'main',
    'near',
    'parent',
    'type',
    'was',
    '__proto__',
    'length',
  ]
})
