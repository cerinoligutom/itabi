import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { add, currency, money, split } from './money.ts'

const MAX = Number.MAX_SAFE_INTEGER
const minor = fc.maxSafeInteger()
const shares = fc
  .array(fc.oneof(fc.nat(5), fc.maxSafeNat()), { minLength: 1, maxLength: 20 })
  .filter((list) => list.some((share) => share > 0))
const units = (parts: { minor: number }[]) => parts.map((part) => part.minor)
const total = (parts: { minor: number }[]) =>
  parts.reduce((sum, part) => sum + BigInt(part.minor), 0n)

describe('an amount', () => {
  test('is a whole number with the line of its currency', () => {
    expect(money(1250, 'php')).toEqual({ minor: 1250, currency: 'php' })
    expect(Object.is(money(-0, 'php').minor, 0)).toBe(true)
  })

  test.each([0.1, 12.5, Number.NaN, Infinity, MAX + 1, -MAX - 1])('is never %s', (bad) => {
    expect(() => money(bad, 'php')).toThrow(RangeError)
  })

  test('is never a fraction, whatever the number', async () => {
    await fc.assert(
      fc.property(fc.double(), (value) => {
        if (Number.isSafeInteger(value)) expect(money(value, 'php').minor).toBe(value + 0)
        else expect(() => money(value, 'php')).toThrow(RangeError)
      }),
    )
  })
})

describe('a line in the list of currencies', () => {
  const pesos = { id: 'line-1', code: 'PHP', symbol: '₱', decimals: 2 }

  test('holds the code, the symbol and the decimals, and money names it', () => {
    expect(currency(pesos)).toEqual(pesos)
    expect(money(1250, pesos.id).currency).toBe('line-1')
  })

  test('is its own currency, even with the code of another one', () => {
    const other = { ...pesos, id: 'line-2' }
    expect(() => add(money(1, pesos.id), money(1, other.id))).toThrow(TypeError)
  })

  test('has 0 to 8 decimals', async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.integer({ min: -20, max: 20 }), fc.double()), (decimals) => {
        const make = () => currency({ ...pesos, decimals })
        if ([0, 1, 2, 3, 4, 5, 6, 7, 8].includes(decimals + 0)) {
          expect(make().decimals).toBe(decimals)
        } else expect(make).toThrow(RangeError)
      }),
    )
  })

  test.each(['id', 'code', 'symbol'])('needs its %s', (part) => {
    expect(() => currency({ ...pesos, [part]: '' })).toThrow(RangeError)
  })
})

describe('adding', () => {
  test('adds two amounts of one currency', () => {
    expect(add(money(1250, 'php'), money(-2000, 'php'))).toEqual(money(-750, 'php'))
  })

  test('refuses two currencies', async () => {
    await fc.assert(
      fc.property(minor, minor, fc.string(), fc.string(), (a, b, first, second) => {
        fc.pre(first !== second)
        expect(() => add(money(a, first), money(b, second))).toThrow(TypeError)
      }),
    )
  })

  test('refuses a sum that is too large to be exact', () => {
    expect(add(money(MAX - 1, 'php'), money(1, 'php')).minor).toBe(MAX)
    expect(() => add(money(MAX, 'php'), money(1, 'php'))).toThrow(RangeError)
    expect(() => add(money(-MAX, 'php'), money(-1, 'php'))).toThrow(RangeError)
  })

  test('is exact or refused', async () => {
    await fc.assert(
      fc.property(minor, minor, (a, b) => {
        const exact = BigInt(a) + BigInt(b)
        if (exact > BigInt(MAX) || exact < BigInt(-MAX)) {
          expect(() => add(money(a, 'php'), money(b, 'php'))).toThrow(RangeError)
        } else expect(BigInt(add(money(a, 'php'), money(b, 'php')).minor)).toBe(exact)
      }),
    )
  })

  test('refuses an amount that was never checked, even if the sum would look fine', () => {
    const huge = { minor: 1e300, currency: 'php' }
    expect(() => add(huge, { minor: -1e300, currency: 'php' })).toThrow(RangeError)
    expect(() => add({ minor: 0.5, currency: 'php' }, { minor: 0.5, currency: 'php' })).toThrow()
  })
})

describe('splitting', () => {
  test.each([
    [100, [1, 1, 1], [34, 33, 33]],
    [-100, [1, 1, 1], [-34, -33, -33]],
    [2, [1, 1, 1], [1, 1, 0]],
    [100, [1, 0, 3], [25, 0, 75]],
    // The part that lost the most gets the unit, wherever it stands
    [10, [1, 2], [3, 7]],
    [0, [1, 1], [0, 0]],
    [MAX, [MAX, MAX], [(MAX + 1) / 2, (MAX - 1) / 2]],
  ])('%i by %j gives %j', (amount, by, parts) => {
    expect(units(split(money(amount, 'php'), by))).toEqual(parts)
  })

  test('never loses or invents a unit, and keeps the currency', async () => {
    await fc.assert(
      fc.property(minor, shares, (amount, by) => {
        const parts = split(money(amount, 'php'), by)
        expect(total(parts)).toBe(BigInt(amount))
        expect(parts).toHaveLength(by.length)
        expect(parts.every((part) => part.currency === 'php')).toBe(true)
      }),
    )
  })

  test('gives each part less than one unit away from its exact share', async () => {
    await fc.assert(
      fc.property(minor, shares, (amount, by) => {
        const all = by.reduce((sum, share) => sum + BigInt(share), 0n)
        for (const [index, part] of split(money(amount, 'php'), by).entries()) {
          const off = BigInt(part.minor) * all - BigInt(amount) * BigInt(by[index] ?? 0)
          expect(off < all && off > -all).toBe(true)
        }
      }),
    )
  })

  test('mirrors a refund', async () => {
    await fc.assert(
      fc.property(minor, shares, (amount, by) => {
        const paid = units(split(money(amount, 'php'), by))
        expect(units(split(money(-amount, 'php'), by))).toEqual(paid.map((part) => 0 - part))
      }),
    )
  })

  test.each([[[]], [[0, 0]], [[-1, 2]], [[1.5, 1]], [[Number.NaN]], [[MAX + 1]]])(
    'refuses the shares %j',
    (by) => {
      expect(() => split(money(100, 'php'), by)).toThrow(RangeError)
    },
  )
})
