import { readFileSync } from 'node:fs'

import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'

import { readEntry, writeEntry, type Reading } from './entry.ts'
import { bookId, deviceId, entryId } from './id.ts'
import { canonical } from './json.ts'
import { roleIn, type Entry } from './kinds.ts'
import { entry as anId, kind, oneOf } from './shapes.ts'
import { TEN } from './testing/ten.ts'

type Parts = Record<string, unknown>
const record = readFileSync(
  new URL('../../docs/decisions/0001-entry-form-and-lock.md', import.meta.url),
  'utf8',
)
const [A, B, C] = ['a', 'b', 'c'].map((sign) => sign.repeat(32)) as [string, string, string]
const peso = (minor: number) => ({ currency: C, minor })
const now = { at: 1799582400000, clock: 1799582400000, number: 1, offset: 480, tick: 0 }
const written = { ...now, zone: 'Asia/Manila' }

// One of each kind, with every part that it can have
const BODIES = {
  currency: { code: 'PHP', decimals: 2, symbol: '₱' },
  account: { balance: peso(-5), name: 'Cash', type: 'hand' },
  expense: {
    ...{ account: A, alike: [A, B], amount: peso(5), category: B, day: '2027-01-11' },
    ...{ name: 'Cake', note: 'Two slices' },
  },
  income: { account: A, amount: peso(0), day: '2027-01-11' },
  transfer: {
    ...{ alike: [], amount: peso(5), day: '2027-01-11', fee: { amount: peso(1), category: B } },
    ...{ from: A, note: 'Cash', to: B },
  },
  count: { account: A, amount: peso(-5), before: A, gap: 'other', knew: [] },
  correct: { of: A, set: { amount: peso(5), note: null }, was: { amount: B } },
  remove: { fixes: [C], of: A, saw: [A, B], stays: C },
  putback: { of: A },
  answer: { about: [A, B], day: A, says: 'before' },
  device: { device: B, key: 'a'.repeat(64), name: 'Phone', number: 2, role: 'none', version: 1 },
  switch: { features: ['budgets', 'categories'], on: false },
}
type Name = keyof typeof BODIES
const whole = (kind: string, body: unknown, more: Parts = {}): Parts => ({
  ...{ body, by: B, form: 1, kind, written },
  ...more,
})
const read = (kind: string, body: unknown, more?: Parts) =>
  readEntry(canonical(whole(kind, body, more)), {})
/** The kind with some parts changed. One that is undefined is left out */
const change = (kind: Name, parts: Parts, more?: Parts) =>
  read(kind, { ...BODIES[kind], ...parts }, more)

describe('the ten entries of the decision record', () => {
  test('stand there letter for letter, with their IDs', () => {
    const there = [...record.matchAll(/^id +(\w+)\n(?:\w+ .*\n)+(\{.*\})$/gm)]
    expect(there.map(([, id, text]) => ({ id, text }))).toEqual(Object.values(TEN))
  })

  test.each(Object.entries(TEN))('%s comes back letter for letter', (name, { text }) => {
    const reading = readEntry(text, {})
    expect(reading.text).toBe(text)
    // The category belongs to a feature, and no feature was handed in
    expect(reading.state).toBe(name === 'cakes' ? 'unknown' : 'right')
    if (reading.state === 'right') expect(writeEntry(reading.entry, {})).toBe(text)
  })
})

describe('every kind', () => {
  test.each(Object.entries(BODIES))('%s is written and read', (kind, body) => {
    const entry = whole(kind, body) as Entry
    const text = writeEntry(entry, {})
    expect(readEntry(text, {})).toEqual({ text, raw: entry, written, state: 'right', entry })
  })

  const needed = {
    currency: ['code', 'decimals', 'symbol'],
    account: ['balance', 'name', 'type'],
    expense: ['account', 'amount', 'day'],
    income: ['account', 'amount', 'day'],
    transfer: ['amount', 'day', 'from', 'to'],
    count: ['account', 'amount', 'before', 'gap', 'knew'],
    correct: ['of', 'set', 'was'],
    remove: ['of', 'saw'],
    putback: ['of'],
    // Needed here because of its word, “before”
    answer: ['about', 'day', 'says'],
    device: ['device', 'key', 'name', 'number', 'role', 'version'],
    switch: ['features', 'on'],
  }
  test.each(Object.entries(needed))('%s needs exactly these parts: %j', (kind, parts) => {
    for (const part of Object.keys(BODIES[kind as Name])) {
      const without = change(kind as Name, { [part]: undefined })
      if (parts.includes(part))
        expect(without, part).toMatchObject({ state: 'wrong', line: 'part' })
      else expect(without, part).toMatchObject({ state: 'right' })
    }
  })

  test.each(Object.entries(BODIES))('%s takes no part that holds something else', (kind, body) => {
    for (const [part, held] of Object.entries(body)) {
      for (const other of [[7], {}, 7, 'x', true]) {
        // Text may turn into other text, and “set” and “was” may be empty. The limits are tested below
        const fits =
          typeof other === 'object' ? ['set', 'was'].includes(part) : typeof held === typeof other
        if (fits && !Array.isArray(other)) continue
        const reading = change(kind as Name, { [part]: other })
        expect(reading, `${part}: ${JSON.stringify(other)}`).toMatchObject({ state: 'wrong' })
      }
    }
  })
})

describe('what this version does not know', () => {
  test('is passed over if it is a part, at any depth, and stays in the text', () => {
    const more = { amount: { ...peso(5), rate: '1.5' }, place: { deep: [1] } }
    const reading = change('expense', more, { request: 1 })
    expect(reading).toMatchObject({ state: 'right', raw: { body: more, request: 1 } })
    expect(reading).toHaveProperty('entry', whole('expense', BODIES.expense))
    expect(reading.text).toContain('"place":{"deep":[1]}')
  })

  test.each([
    ['account', 'type', 'credit'],
    ['count', 'gap', 'lost'],
    ['answer', 'says', 'maybe'],
    ['device', 'role', 'assistant'],
  ] as const)('is passed over if it is a word: %s with the %s “%s”', (kind, part, word) => {
    const reading = change(kind, { [part]: word })
    expect(reading).toMatchObject({ state: 'right', raw: { body: { [part]: word } } })
    expect(reading).toHaveProperty(['entry', 'body', part], undefined)
  })

  test.each(['plan', 'categories/category', 'constructor', '__proto__', 'entry'])(
    'is kept in silence if it is the kind “%s”',
    (kind) => {
      const reading = read(kind, { any: 1 }, { must: ['expense'] })
      expect(reading).toMatchObject({ state: 'unknown', written, raw: { kind } })
    },
  )

  test('allows nothing if it is a role, or the version of one', () => {
    const role = (parts: Parts) => {
      const reading = change('device', parts)
      if (reading.state !== 'right' || reading.entry.kind !== 'device') throw new Error('no device')
      return roleIn(reading.entry.body)
    }
    expect(role({ role: 'owner' })).toBe('owner')
    expect(role({ role: 'none' })).toBe('none')
    expect(role({ role: 'assistant' })).toBeUndefined()
    expect(role({ role: 'owner', version: 2 })).toBeUndefined()
  })

  test.each([
    ...['plan', 'expense.settles', 'account.type=credit', 'entry.request', 'transfer.fee.amount'],
    ...['expense.type=hand', 'account.type=', 'account.name=Cash', 'entry', 'body', 'constructor'],
    'categories/category',
  ])('is missing if `must` names it: %s', (name) => {
    const reading = change('expense', {}, { must: [name] })
    expect(reading).toMatchObject({ state: 'missing', written, raw: { must: [name] } })
    expect(reading).not.toHaveProperty('entry')
  })

  test.each([
    ...['expense', 'expense.day', 'transfer.fee', 'correct.set', 'account.type=hand', 'entry.must'],
    ...['answer.says=skip', 'device.role=none', 'count.gap=other', 'entry.written'],
  ])('is not what `must` names here: %s', (name) => {
    expect(change('expense', {}, { must: [name] }).state).toBe('right')
  })

  test('is found in `must` before the kind and the body are looked at', () => {
    expect(read('plan', {}, { must: ['plan'] }).state).toBe('missing')
    expect(change('expense', { day: 'x' }, { must: ['expense.settles'] }).state).toBe('missing')
    expect(change('expense', {}, { must: ['expense.settles'], by: 'x' }).state).toBe('wrong')
  })

  // What comes later, as the record shows it in section 7, without what every entry holds
  test('is what the record says for everything that comes later', () => {
    const later = [
      ...record.matchAll(/^\{"body".*"kind":"[^}]*\}$/gm),
      ...record.matchAll(/^\{"body".*"request".*\}$/gm),
    ]
    const states = later
      .map(([text]) => JSON.parse(text) as Parts)
      .filter((entry) => !entry.by)
      .map((entry) => [entry.kind, readEntry(canonical({ ...whole('', {}), ...entry }), {}).state])
    expect(states).toEqual([
      ...[
        ['plan', 'missing'],
        ['plan-change', 'missing'],
        ['expense', 'missing'],
      ],
      ...[
        ['period', 'unknown'],
        ['switch', 'right'],
        ['correct', 'missing'],
      ],
      ...[
        ['expense', 'right'],
        ['account', 'missing'],
        ['expense', 'missing'],
      ],
    ])
  })
})

describe('a higher form', () => {
  // The number counts as it is read, rounded to 64 bits
  test.each(['2', '9007199254740991', '9007199254740991.1', '1.99999999999999999'])(
    'is kept and nothing else in it is looked at: %s',
    (form) => {
      const text = `{"form":${form}, "form":${form},"x":[null,0.5,1e300]}`
      expect(readEntry(text, {})).toEqual({ text, state: 'newer' })
    },
  )

  test.each(['9007199254740992', '9007199254740991.6', '1e+300', '1.5', '-0'])(
    'is not %s, which no text can hold',
    (form) => {
      const text = TEN.snack.text.replace('"form":1', `"form":${form}`)
      expect(readEntry(text, {})).toMatchObject({ state: 'wrong', line: 'text' })
    },
  )

  test.each([0, -1, '2', [2], true])('is not %j', (form) => {
    const reading = change('expense', {}, { form })
    expect(reading).toMatchObject({ state: 'wrong', line: 'part' })
    // Without a form that is known, there is no place in the order
    expect(reading).not.toHaveProperty('written')
  })

  test('counts only within the limits of size', () => {
    const text = (length: number) => `{"form":2,"x":"${'a'.repeat(length)}"}`
    expect(readEntry(text(65_536 - 17), {}).state).toBe('newer')
    expect(readEntry(text(65_536 - 16), {})).toMatchObject({ state: 'wrong', line: 'text' })
  })
})

describe('a text that cannot be right', () => {
  const { text } = TEN.snack
  test.each([
    ['a space', text.replace('":', '": ')],
    ['a new line behind it', `${text}\n`],
    ['a mark in front', `\ufeff${text}`],
    ['another order', `{"form":1,${text.slice(1).replace('"form":1,', '')}`],
    ['a part that is there twice', text.replace('"form":1', '"form":1,"form":1')],
    ['a character written in another way', text.replace('Two', '\\u0054wo')],
    ['half a character', text.replace('Two', '\\ud83d')],
    ['a number beyond the range', text.replace('"form":1', '"form":1,"g":1e+300')],
    ['a fraction', text.replace('26500', '26500.5')],
    ['a number written in another way', text.replace('26500', '265e2')],
    ['minus zero', text.replace('26500', '-0')],
    ['null', text.replace('26500', 'null')],
    ['null in a part that is not known', text.replace('"form":1', '"form":1,"g":[{"h":null}]')],
    ['null', 'null'],
    ['17 levels', text.replace('26500', `${'['.repeat(14)}${']'.repeat(14)}`)],
    ['nothing', ''],
    ['no JSON', text.slice(0, -1)],
  ])('has %s', (_, broken) => {
    expect(broken).not.toBe(text)
    const reading = readEntry(broken, {})
    expect(reading).toMatchObject({ text: broken, state: 'wrong', line: 'text' })
    expect(reading).not.toHaveProperty('written')
  })

  test('has null anywhere but right inside `set`', () => {
    expect(change('correct', { set: { note: null, plan: null } }).state).toBe('right')
    for (const set of [null, [null], { fee: { category: null } }, { list: [null] }]) {
      expect(change('correct', { set })).toMatchObject({ state: 'wrong', line: 'text' })
    }
    expect(change('correct', {}, { set: { a: null } })).toMatchObject({ line: 'text' })
    const named = JSON.parse('{"__proto__":null}') as Parts
    expect(change('correct', { set: named }).state).toBe('right')
    for (const more of [{ set: { fee: named } }, { was: named }, named]) {
      expect(change('correct', more)).toMatchObject({ state: 'wrong', line: 'text' })
    }
  })

  test('is still read as far as it goes, and the last of two parts holds', () => {
    const twice = text.replace('"kind":"expense"', '"kind":"income","kind":"expense"')
    expect(readEntry(twice, {}).raw).toEqual(JSON.parse(text))
  })

  test.each(['[]', '7', '"a"', '{}'])('or that holds no entry: %s', (other) => {
    expect(readEntry(other, {})).toEqual({ text: other, raw: {}, state: 'wrong', line: 'part' })
  })

  test('is no list of one text', () => {
    for (const one of [text, '{"form":2}']) {
      const notText = [one] as unknown as string
      expect(readEntry(notText, {})).toMatchObject({ state: 'wrong', line: 'text' })
    }
  })
})

describe('the limits', () => {
  const MOST = 999_999_999_999_999
  const from = Date.UTC(2000, 0)
  const to = Date.UTC(2200, 0) - 1
  const clock = (part: string) => (held: unknown) =>
    change('expense', {}, { written: { ...written, [part]: held } })
  const part = (kind: Name, name: string) => (held: unknown) => change(kind, { [name]: held })
  // Each cake is two characters, as in .length
  const text = (most: number): [string[], string[]] => [
    ['a', 'a'.repeat(most), '🍰'.repeat(most / 2)],
    ['', 'a'.repeat(most + 1), `${'🍰'.repeat(most / 2)}a`],
  ]
  const ids = Array.from({ length: 20 }, (_, at) => String(at).padStart(32, '0'))
  const days = ['1900-01-01', '2028-02-29', '2199-12-31']
  const noDays = ['1899-12-31', '2200-01-01', '2027-02-29', '2027-1-1', '', '2027-01-11T00:00Z']

  test.each<[string, string, (held: unknown) => Reading, unknown[], unknown[]]>([
    [
      'amount',
      'an amount',
      (n) => change('income', { amount: peso(n as number) }),
      [0, MOST],
      [-1, MOST + 1],
    ],
    [
      'amount',
      'a fee',
      (n) => change('transfer', { fee: { amount: peso(n as number) } }),
      [0, MOST],
      [-1, MOST + 1],
    ],
    [
      'amount',
      'a balance',
      (n) => change('account', { balance: peso(n as number) }),
      [-MOST, MOST],
      [-MOST - 1, MOST + 1],
    ],
    [
      'amount',
      'a count',
      (n) => change('count', { amount: peso(n as number) }),
      [-MOST, MOST],
      [-MOST - 1, MOST + 1],
    ],
    ['day', 'a day', part('expense', 'day'), days, noDays],
    ['day', 'the day of a transfer', part('transfer', 'day'), days, noDays],
    ['clock', 'at', clock('at'), [from, to], [from - 1, to + 1]],
    ['clock', 'clock', clock('clock'), [from, to], [from - 1, to + 1]],
    ['clock', 'tick', clock('tick'), [0, 1e9], [-1, 1e9 + 1]],
    ['clock', 'number', clock('number'), [1, 1e9], [0, 1e9 + 1]],
    ['clock', 'offset', clock('offset'), [-1440, 1440], [-1441, 1441]],
    ['clock', 'zone', clock('zone'), ...text(60)],
    ['name', 'a name', part('expense', 'name'), ...text(200)],
    ['name', 'the name of an account', part('account', 'name'), ...text(200)],
    ['name', 'the name of a device', part('device', 'name'), ...text(200)],
    ['name', 'a note', part('expense', 'note'), ...text(2000)],
    ['name', 'a code', part('currency', 'code'), ...text(12)],
    ['name', 'a symbol', part('currency', 'symbol'), ...text(12)],
    ['name', 'a word', part('account', 'type'), ...text(100)],
    ['name', 'a feature', (one) => change('switch', { features: [one] }), ...text(100)],
    ['part', 'decimals', part('currency', 'decimals'), [0, 8], [-1, 9]],
    ['part', 'the number of a record', part('device', 'number'), [1, 1e9], [0, 1e9 + 1]],
    ['part', 'the version of a role', part('device', 'version'), [1, 1e9], [0, 1e9 + 1]],
    [
      'part',
      'a key',
      part('device', 'key'),
      ['0f'.repeat(32)],
      ['0F'.repeat(32), 'a'.repeat(63), `${'a'.repeat(64)}\n`],
    ],
    [
      'part',
      'an ID',
      part('putback', 'of'),
      [ids[0]],
      [A.toUpperCase(), 'a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), `${A}\n`],
    ],
    [
      'list',
      'alike',
      part('expense', 'alike'),
      [[], [A], ids],
      [
        [B, A],
        [A, A],
      ],
    ],
    [
      'list',
      'knew',
      part('count', 'knew'),
      [[], [A], ids],
      [
        [B, A],
        [A, A],
      ],
    ],
    [
      'list',
      'fixes',
      part('remove', 'fixes'),
      [[], [A], ids],
      [
        [B, A],
        [A, A],
      ],
    ],
    [
      'list',
      'saw',
      part('remove', 'saw'),
      [[A], [A, B]],
      [
        [B, A],
        [A, A],
      ],
    ],
    ['list', 'about', part('answer', 'about'), [[A], ids], [[], [B, A], [A, A]]],
    [
      'list',
      'features',
      part('switch', 'features'),
      [['a'], ['a', 'b']],
      [[], ['b', 'a'], ['a', 'a']],
    ],
    [
      'list',
      'must',
      (must) => change('expense', {}, { must }),
      [['expense'], ['expense', 'income']],
      [[], ['income', 'expense'], ['expense', 'expense']],
    ],
  ])('%s: %s', (line, _, make, right, wrong) => {
    for (const held of right)
      expect(make(held), JSON.stringify(held)).toMatchObject({ state: 'right' })
    for (const held of wrong)
      expect(make(held), JSON.stringify(held)).toMatchObject({ state: 'wrong', line })
  })

  test('of what every entry holds are part of every kind, and one that is wrong keeps its place', () => {
    for (const more of [
      { by: 'x' },
      { kind: 7 },
      { body: [] },
      { must: 'expense' },
      { written: 1 },
    ]) {
      const reading = change('expense', {}, more)
      expect(reading).toMatchObject({ state: 'wrong', line: 'part' })
      expect(reading.written).toEqual('written' in more ? undefined : written)
    }
    expect(change('device', {}, { must: ['device'] })).toMatchObject({ line: 'part' })
    expect(change('expense', {}, { written: { ...written, number: 0 } }).written).toBeUndefined()
  })

  test('on a transfer: two accounts, and a fee in the currency of the amount', () => {
    expect(change('transfer', { to: A })).toMatchObject({ line: 'transfer' })
    const fee = { amount: { currency: B, minor: 1 } }
    expect(change('transfer', { fee })).toMatchObject({ line: 'transfer' })
  })

  test('on a removal: it lists what it removes', () => {
    expect(change('remove', { saw: [B] })).toMatchObject({ line: 'removal' })
    expect(change('remove', { saw: [] })).toMatchObject({ line: 'removal' })
  })

  test('on an answer: only “before” and “after” need the day', () => {
    for (const says of ['before', 'after']) {
      expect(change('answer', { day: undefined, says })).toMatchObject({ line: 'part' })
    }
    for (const says of ['two', 'mine', 'leave', 'wait', 'yes', 'no', 'skip', 'maybe']) {
      expect(change('answer', { day: undefined, says }).state).toBe('right')
    }
  })

  test.each(['final', '__proto__', 'constructor', 'toString', '7'])(
    'on `was`: each value is an ID, also for a part that is not known: %s',
    (name) => {
      const was = (held: unknown) =>
        change('correct', { was: JSON.parse(`{"${name}":${JSON.stringify(held)}}`) })
      expect(was(A).state).toBe('right')
      for (const held of [7, 'x', [A], {}, true]) {
        expect(was(held)).toMatchObject({ state: 'wrong', line: 'part' })
      }
    },
  )

  test('on a kind and on what `must` names: 100 characters, as in .length', () => {
    const [[, most, cakes], [, ...beyond]] = text(100)
    for (const held of [most, cakes]) {
      expect(read(held!, {}).state).toBe('unknown')
      expect(change('expense', {}, { must: [held] }).state).toBe('missing')
    }
    for (const held of beyond) {
      expect(read(held, {})).toMatchObject({ state: 'wrong', line: 'name' })
      expect(change('expense', {}, { must: [held] })).toMatchObject({
        state: 'wrong',
        line: 'name',
      })
    }
  })

  test('name the line that stands first in the table', () => {
    const many = { alike: [B, A], amount: peso(-1), day: 'x', name: '' }
    expect(change('expense', many)).toMatchObject({ line: 'amount' })
    expect(change('expense', { ...many, amount: peso(1) })).toMatchObject({ line: 'day' })
  })
})

describe('a correction of the book itself', () => {
  // “pnpm types” checks this one too: `of` takes either ID, and can be compared with either
  test('has the ID of the book in `of`', () => {
    let next = 0
    const random = (length: number) => new Uint8Array(length).fill(++next)
    const [book, main, by] = [bookId(random), entryId(random), deviceId(random)]
    const body = { of: book, set: { main }, was: {} }
    const entry: Entry = { body, by, form: 1, kind: 'correct', written }
    const reading = readEntry(writeEntry(entry, {}), {})
    if (reading.state !== 'right' || reading.entry.kind !== 'correct') throw new Error('not right')
    expect(reading.entry.body.of === book).toBe(true)
    expect(reading.entry.body.of === main).toBe(false)
  })
})

describe('the kinds of features', () => {
  const features = {
    'made/up': kind(z.object({ of: anId, way: oneOf('up', 'down').optional() }), ['way']),
  }
  test('are read and written like the others', () => {
    const entry = whole('made/up', { of: A, way: 'up' }) as Entry<typeof features>
    const text = writeEntry(entry, features)
    expect(readEntry(text, features)).toMatchObject({ state: 'right', entry })
    expect(readEntry(text, {}).state).toBe('unknown')
  })

  test('bring the names that `must` can hold', () => {
    const state = (name: string, known: object) =>
      readEntry(canonical(whole('expense', BODIES.expense, { must: [name] })), { ...known }).state
    for (const name of ['made/up', 'made/up.of', 'made/up.way=down']) {
      expect(state(name, features)).toBe('right')
      expect(state(name, {})).toBe('missing')
    }
    expect(state('made/up.way=left', features)).toBe('missing')
  })
})

describe('writing', () => {
  test.each([
    ['cannot be right', { amount: peso(-777) }],
    ['holds a part that is not known', { catgory: '777' }],
    ['has a name that no text can hold', { name: '777\ud83d' }],
  ])('refuses what %s, and does not say what was in it', (_, parts) => {
    const entry = whole('expense', { ...BODIES.expense, ...parts }) as Entry
    expect(() => writeEntry(entry, {})).toThrow(RangeError)
    expect(() => writeEntry(entry, {})).not.toThrow(/777/)
  })

  test('refuses a word, a kind or a name in `must` that is not known', () => {
    const odd = [
      whole('account', { ...BODIES.account, type: 'credit' }),
      whole('plan', {}),
      whole('expense', BODIES.expense, { must: ['plan'] }),
      whole('expense', BODIES.expense, { form: 2 }),
    ]
    for (const entry of odd) expect(() => writeEntry(entry as Entry, {})).toThrow(RangeError)
  })
})

describe('whatever comes', () => {
  test('is checked in one way on every engine, without code that is built from text', () => {
    expect(z.config().jitless).toBe(true)
  })

  test('nothing makes the reader fail, and the text stays as it came', async () => {
    const texts = Object.values(TEN).map(({ text }) => text)
    const spliced = fc
      .tuple(fc.constantFrom(...texts), fc.nat(600), fc.nat(5), fc.string({ unit: 'binary' }))
      .map(([text, at, gone, more]) => text.slice(0, at) + more + text.slice(at + gone))
    await fc.assert(
      fc.property(fc.oneof(spliced, fc.json(), fc.string()), (text) => {
        const reading = readEntry(text, {})
        expect(reading.text).toBe(text)
        if (reading.state === 'right') expect(canonical(JSON.parse(text))).toBe(text)
      }),
      { numRuns: 2000 },
    )
  })

  // A check that compares the length of anything would fail here, because this one cannot become a number
  test.each(Object.entries(BODIES))('%s takes a strange length for what it is', (kind, body) => {
    const strange = { length: { toString: 7, valueOf: 7 } }
    for (const part of Object.keys(body)) {
      const state = part === 'set' ? 'right' : 'wrong'
      expect(change(kind as Name, { [part]: strange }), part).toMatchObject({ state })
    }
    for (const more of [
      { must: strange },
      { kind: strange },
      { written: { ...written, zone: strange } },
    ]) {
      expect(change(kind as Name, {}, more)).toMatchObject({ state: 'wrong' })
    }
  })

  test('names of the language itself are names like any other', () => {
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      const text = TEN.snack.text.replace('{"account"', `{"${name}":{"amount":1},"account"`)
      const sorted = canonical(JSON.parse(text))
      expect(sorted).toContain(`"${name}":{"amount":1}`)
      const reading = readEntry(sorted, {})
      expect(reading.state).toBe('right')
      expect(reading).toHaveProperty('entry.body.amount.minor', 26500)
      const set = JSON.parse(`{"${name}":"${A}"}`) as Parts
      const correction = change('correct', { set, was: set })
      if (correction.state !== 'right') throw new Error('not right')
      // Nothing of a correction gets lost on the way
      expect(canonical(correction.entry)).toBe(correction.text)
      expect(writeEntry(correction.entry, {})).toBe(correction.text)
      // And nothing that is not known is left out in silence
      const odd = (parts: Parts) => JSON.parse(canonical(whole('putback', parts))) as Entry
      const more = JSON.parse(`{"of":"${A}","${name}":7}`) as Parts
      expect(() => writeEntry(odd(more), {})).toThrow(RangeError)
    }
  })
})
