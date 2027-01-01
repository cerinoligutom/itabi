import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { day } from './day.ts'
import { money, type Currency } from './money.ts'
import { convert, rate, type Rate } from './rate.ts'
import { changing } from './testing/changing.ts'

const line = (code: string, decimals: number): Currency => ({
  id: `line-${code}`,
  code,
  symbol: code,
  decimals,
})
const usd = line('USD', 2)
const php = line('PHP', 2)
const jpy = line('JPY', 0)

const between = (from: Currency, to: Currency, value: string): Rate => ({
  from: from.code,
  to: to.code,
  value,
  day: day('2027-03-03'),
  source: 'made-up',
})
const converted = (minor: number, from: Currency, to: Currency, value: string) =>
  convert(money(minor, from.id), from, to, between(from, to, value))

describe('a rate', () => {
  test('is decimal text with its day and its source', () => {
    expect(rate(between(usd, php, '58.125'))).toEqual({
      from: 'USD',
      to: 'PHP',
      value: '58.125',
      day: '2027-03-03',
      source: 'made-up',
    })
  })

  test.each(['0', '0.000', '-1', '+1', '1.', '.5', '01', '1e3', '1,5', ' 1', '', 'NaN'])(
    'is never “%s”',
    (value) => {
      expect(() => rate(between(usd, php, value))).toThrow(RangeError)
    },
  )

  test('is never a floating-point number', () => {
    const number = 58.125 as unknown as string
    expect(() => rate(between(usd, php, number))).toThrow(RangeError)
  })

  test('needs a real day', () => {
    const good = between(usd, php, '58')
    expect(() => rate({ ...good, day: '2027-02-29' as Rate['day'] })).toThrow(RangeError)
  })

  test.each(['from', 'to', 'source'])('needs its %s, as text', (part) => {
    for (const bad of ['', undefined, 5, ['USD']]) {
      expect(() => rate({ ...between(usd, php, '58'), [part]: bad })).toThrow(RangeError)
    }
  })
})

describe('converting', () => {
  test.each([
    [20000, usd, php, '58', 1160000],
    [-20000, usd, php, '58', -1160000],
    [500, usd, jpy, '150', 750],
    [750, jpy, usd, '0.008', 600],
    // Half a unit goes away from zero, less than half is dropped
    [1, usd, php, '0.5', 1],
    [-1, usd, php, '0.5', -1],
    [5, usd, php, '0.5', 3],
    [-5, usd, php, '0.5', -3],
    [1, usd, php, '1.4999999999999999999999', 1],
    [-1, usd, php, '0.4999999999999999999999', 0],
    [1, jpy, usd, '0.00675', 1],
  ])('%i %o into %o at %s', (minor, from, to, value, result) => {
    expect(converted(minor, from, to, value)).toEqual(money(result, to.id))
  })

  const decimals = fc.integer({ min: 0, max: 8 })
  const conversion = fc.record({
    minor: fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
    // Up to 999999.999999
    value: fc
      .tuple(fc.nat(999_999), fc.integer({ min: 1, max: 999_999 }))
      .map(([whole, part]) => `${whole}.${String(part).padStart(6, '0')}`),
    from: decimals.map((n) => line('AAA', n)),
    to: decimals.map((n) => line('BBB', n)),
  })
  // A result may be too large to be exact, which is refused
  const outcome = (minor: number, from: Currency, to: Currency, value: string) => {
    try {
      return converted(minor, from, to, value).minor
    } catch {
      return null
    }
  }

  test('is never more than half a unit off, and half goes away from zero', async () => {
    await fc.assert(
      fc.property(conversion, ({ minor, value, from, to }) => {
        const result = outcome(minor, from, to, value)
        // Both sides in millionths of the smallest unit of `from`
        const bottom = 10n ** BigInt(6 + from.decimals)
        const exact = BigInt(minor) * BigInt(value.replace('.', '')) * 10n ** BigInt(to.decimals)
        const size = (n: bigint) => (n < 0n ? -n : n)
        const pastLimit = size(exact) - BigInt(Number.MAX_SAFE_INTEGER) * bottom
        expect(result === null).toBe(2n * pastLimit >= bottom)
        if (result === null) return
        const off = size(BigInt(result) * bottom - exact)
        expect(2n * off <= bottom).toBe(true)
        if (2n * off === bottom) expect(size(BigInt(result) * bottom) > size(exact)).toBe(true)
      }),
    )
  })

  test('a refund at the same rate is exactly minus the purchase', async () => {
    await fc.assert(
      fc.property(conversion, ({ minor, value, from, to }) => {
        const paid = outcome(minor, from, to, value)
        expect(outcome(-minor, from, to, value)).toBe(paid === null ? null : 0 - paid)
      }),
    )
  })

  test('refuses another currency than the rate is for', () => {
    const dollars = money(100, usd.id)
    expect(() => convert(dollars, php, jpy, between(php, jpy, '2'))).toThrow(TypeError)
    expect(() => convert(dollars, usd, jpy, between(usd, php, '58'))).toThrow(TypeError)
    // Only what the rate is from is wrong here
    expect(() => convert(dollars, usd, php, between(jpy, php, '0.4'))).toThrow(TypeError)
    // A rate is never turned around
    expect(() => convert(dollars, usd, php, between(php, usd, '0.5'))).toThrow(TypeError)
  })

  test('refuses a rate that was never checked', () => {
    const unsourced = { ...between(usd, php, '58'), source: '' }
    expect(() => convert(money(100, usd.id), usd, php, unsourced)).toThrow(RangeError)
  })

  test('refuses an amount that was never checked, even if the result would be exact', () => {
    const inexact = { minor: Number.MAX_SAFE_INTEGER + 1, currency: usd.id }
    expect(() => convert(inexact, usd, php, between(usd, php, '0.5'))).toThrow(RangeError)
  })

  test.each([
    ['decimals', 0],
    ['code', 'Y'],
    ['symbol', '$'],
  ] as const)('refuses one line with two kinds of %s', (part, other) => {
    const one = line('X', 2)
    const two = { ...one, [part]: other }
    expect(() => convert(money(100, one.id), one, two, between(one, two, '1'))).toThrow(TypeError)
  })

  test.each(['2', '0.99999999999999999999', '1.00000000000000000001'])(
    'refuses a rate of %s within one line, even if rounding would hide it',
    (value) => {
      expect(() => converted(100, usd, { ...usd }, value)).toThrow(TypeError)
    },
  )

  test.each(['1', '1.0', '1.00000000'])('keeps the amount within one line at %s', (value) => {
    expect(converted(-100, usd, { ...usd }, value)).toEqual(money(-100, usd.id))
  })

  test('still checks the amount and the rate within one line', () => {
    const by = between(usd, usd, '1')
    expect(() => convert(money(0, php.id), usd, usd, by)).toThrow(TypeError)
    expect(() => convert(money(0, usd.id), usd, usd, { ...by, source: '' })).toThrow(RangeError)
    expect(() => convert(money(0, usd.id), usd, usd, between(php, php, '1'))).toThrow(TypeError)
    expect(() => converted(0, usd, usd, '2')).toThrow(TypeError)
  })

  test('takes two lines with one code, as two phones that were offline would make them', () => {
    const mine = line('PHP', 2)
    const yours = { ...line('PHP', 0), id: 'line-yours' }
    expect(converted(500, mine, yours, '1')).toEqual(money(5, yours.id))
    expect(converted(500, mine, yours, '2')).toEqual(money(10, yours.id))
  })

  test.each([
    ['id', ''],
    ['code', 'Y'],
    ['decimals', 0],
  ] as const)('reads each line once, with its %s turning into %j', (part, later) => {
    const dollars = money(100, usd.id)
    const pesos = money(5800, php.id)
    const by = between(usd, php, '58')
    expect(convert(dollars, changing(usd, part, later), php, by)).toEqual(pesos)
    expect(convert(dollars, usd, changing(php, part, later), by)).toEqual(pesos)
  })

  test('reads the amount and the rate once', () => {
    const dollars = changing(money(100, usd.id), 'currency', php.id)
    const by = changing(between(usd, php, '58'), 'value', '0')
    expect(convert(dollars, usd, php, by)).toEqual(money(5800, php.id))
  })

  test('refuses a line that cannot be right', () => {
    expect(() => converted(100, line('USD', 9), php, '1')).toThrow(RangeError)
    expect(() => converted(100, usd, line('PHP', 1.5), '1')).toThrow(RangeError)
  })

  test('refuses a result that is too large to be exact', () => {
    expect(() => converted(Number.MAX_SAFE_INTEGER, usd, php, '2')).toThrow(RangeError)
  })

  test.each([1, -1])('checks the limit after rounding %i unit', (minor) => {
    const limit = Number.MAX_SAFE_INTEGER
    expect(converted(minor, usd, php, `${limit}.49`)).toEqual(money(minor * limit, php.id))
    expect(() => converted(minor, usd, php, `${limit}.5`)).toThrow(RangeError)
  })

  test('at a rate of one keeps every unit', async () => {
    await fc.assert(
      fc.property(fc.maxSafeInteger(), (minor) => {
        expect(converted(minor, usd, php, '1').minor).toBe(minor)
      }),
    )
  })
})
