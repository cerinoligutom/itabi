import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { add, currency, money, split, TOO_LARGE, total as totalOf, type Money } from './money.ts'
import { changing } from './testing/changing.ts'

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

describe('an amount without the ID of a line', () => {
  test.each([[''], [undefined], [null], [5], [['php']]])('is never made with %j', (id) => {
    expect(() => money(1, id as string)).toThrow(RangeError)
  })

  test('is never added or split', () => {
    const five = { minor: 5 } as Money
    expect(() => add(five, { minor: 7 } as Money)).toThrow(RangeError)
    expect(() => split(five, [1, 1])).toThrow(RangeError)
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

  test.each(['id', 'code', 'symbol'])('needs its %s, as text', (part) => {
    for (const bad of ['', undefined, 5, ['PHP']]) {
      expect(() => currency({ ...pesos, [part]: bad })).toThrow(RangeError)
    }
  })
})

describe('adding', () => {
  test('adds two amounts of one currency', () => {
    expect(add(money(1250, 'php'), money(-2000, 'php'))).toEqual(money(-750, 'php'))
  })

  test('refuses two currencies', async () => {
    const id = fc.string({ minLength: 1 })
    await fc.assert(
      fc.property(minor, minor, id, id, (a, b, first, second) => {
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

  // One amount is fine and the sum would be too, so each side has to be checked by itself
  test('refuses an amount that was never checked, on either side', () => {
    const inexact = { minor: MAX + 1, currency: 'php' }
    expect(() => add(money(-1, 'php'), inexact)).toThrow(RangeError)
    expect(() => add(inexact, money(-1, 'php'))).toThrow(RangeError)
  })
})

describe('a total', () => {
  const sums = (...list: number[]) => list.map((one) => money(one, 'php'))

  test('goes by its exact result, and not by what came up on the way', async () => {
    expect(totalOf(sums(MAX, MAX, 1, -MAX, -MAX), 'php')).toEqual(money(1, 'php'))
    expect(totalOf([], 'php')).toEqual(money(0, 'php'))
    await fc.assert(
      fc.property(fc.array(minor, { maxLength: 9 }), (list) => {
        const all = list.reduce((sum, one) => sum + BigInt(one), 0n)
        const fits = all <= BigInt(MAX) && all >= -BigInt(MAX)
        expect(totalOf(sums(...list), 'php')).toEqual(fits ? money(Number(all), 'php') : TOO_LARGE)
      }),
    )
  })

  test('is too large one unit beyond the range, or with a part that is', () => {
    expect(totalOf(sums(MAX - 1, 1), 'php')).toEqual(money(MAX, 'php'))
    expect(totalOf(sums(MAX, 1), 'php')).toBe(TOO_LARGE)
    expect(totalOf(sums(-MAX, -1), 'php')).toBe(TOO_LARGE)
    expect(totalOf([TOO_LARGE, ...sums(1)], 'php')).toBe(TOO_LARGE)
    expect(totalOf([...sums(1), TOO_LARGE], 'php')).toBe(TOO_LARGE)
  })

  test('is never of two currencies, and never of half a unit, wherever that stands', () => {
    const fine = money(1, 'php')
    const wrong = [
      [money(1, 'jpy'), TypeError],
      [{ minor: 0.5, currency: 'php' }, RangeError],
      [{ minor: MAX + 1, currency: 'php' }, RangeError],
    ] as const
    for (const [one, error] of wrong) {
      for (const other of [fine, TOO_LARGE] as const) {
        expect(() => totalOf([one, other], 'php')).toThrow(error)
        expect(() => totalOf([other, one], 'php')).toThrow(error)
      }
    }
  })
})

describe('a record or a list that changes while it is read', () => {
  const five = money(5, 'a')
  const seven = money(7, 'a')

  test.each([
    ['minor', 1000],
    ['currency', 'b'],
    ['currency', ''],
  ] as const)('is added as first read, with %s turning into %j', (part, later) => {
    expect(add(changing(five, part, later), seven)).toEqual(money(12, 'a'))
    expect(add(five, changing(seven, part, later))).toEqual(money(12, 'a'))
  })

  test.each([2, 0, -1, 1.5])('is split as first read, with a share turning into %d', (later) => {
    expect(units(split(money(10, 'a'), changing([1, 1], 0, later)))).toEqual([5, 5])
  })

  test('is split into parts that add up, with a share that changes at its third reading', () => {
    const shares = [1, 1]
    let reads = 0
    Object.defineProperty(shares, 0, { get: () => (++reads < 3 ? 1 : 2) })
    expect(units(split(money(10, 'a'), shares))).toEqual([5, 5])
  })
})

describe('splitting', () => {
  test('refuses a record that looks like a list of shares', () => {
    const record = { 0: 1, 1: 2, length: 1.5 }
    expect(() => split(money(10, 'a'), record as unknown as number[])).toThrow(RangeError)
  })

  test('assigns each share to its position even if the list iterates backwards', () => {
    const by = [1, 3]
    Object.defineProperty(by, Symbol.iterator, { value: () => by.toReversed().values() })
    expect(units(split(money(100, 'a'), by))).toEqual([25, 75])
  })

  test('refuses a share that disappears while the list is read', () => {
    const by = [1, 3]
    Object.defineProperty(by, 0, { get: () => (by.length = 1) })
    expect(() => split(money(100, 'a'), by)).toThrow(RangeError)
  })

  test('refuses a share that was never filled in', () => {
    const shares: number[] = []
    shares[1] = 1
    expect(() => split(money(10, 'a'), shares)).toThrow(RangeError)
  })

  test('refuses an amount that was never checked, even if each part would be exact', () => {
    expect(() => split({ minor: MAX + 1, currency: 'php' }, [1, 1])).toThrow(RangeError)
  })

  test.each([
    [100, [1, 1, 1], [34, 33, 33]],
    [-100, [1, 1, 1], [-34, -33, -33]],
    [2, [1, 1, 1], [1, 1, 0]],
    [100, [1, 0, 3], [25, 0, 75]],
    // The part that lost the most gets the unit, wherever it stands
    [10, [1, 2], [3, 7]],
    // Three spare units go to the last two parts and then the first of the tied pair
    [5, [1, 1, 3, 3], [1, 0, 2, 2]],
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
