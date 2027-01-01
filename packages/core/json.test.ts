import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { canonical, fits } from './json.ts'

describe('writing in one way', () => {
  test('puts parts in the order of their names, at every depth, with nothing between them', () => {
    expect(canonical({ b: [{ d: 1, c: null }, true], a: '' })).toBe(
      '{"a":"","b":[{"c":null,"d":1},true]}',
    )
  })

  // From RFC 8785: the order goes by UTF-16 units, so the emoji comes before the letter of a higher code
  test('orders names as the RFC does', () => {
    const names = ['\u20ac', '\r', '\ufb33', '1', '\ud83d\ude00', '\u0080', '\u00f6']
    const text = canonical(Object.fromEntries(names.map((name) => [name, 0])))
    expect(Object.keys(JSON.parse(text) as object).toSorted()).toEqual(names.toSorted())
    expect([...text.matchAll(/"(.+?)":/g)].map(([, name]) => name)).toEqual([
      ...['\\r', '1', '\u0080', '\u00f6', '\u20ac', '\ud83d\ude00', '\ufb33'],
    ])
  })

  test('writes each character in one way', () => {
    expect(canonical('\u20ac$\u000f\nA\'B"\\/\u007f\u2028')).toBe(
      '"\u20ac$\\u000f\\nA\'B\\"\\\\/\u007f\u2028"',
    )
  })

  test('leaves out a part that is undefined', () => {
    expect(canonical({ a: undefined, b: 1 })).toBe('{"b":1}')
  })

  test.each([
    ...[0.5, -0, 2 ** 53, -(2 ** 53), 1e300, Number.NaN, Infinity, 1n, undefined, Symbol('a')],
    ...['\ud83d', 'a\ude00b', [undefined], { '\ud83d': 1 }, () => 1],
  ])('refuses %s', (value) => {
    expect(() => canonical({ held: value === undefined ? [value] : value })).toThrow(RangeError)
  })

  test('gives one text for one value, which reads back as the same value', async () => {
    const whole = fc.maxSafeInteger().map((number) => number + 0)
    const held = fc.letrec((tie) => ({
      any: fc.oneof(
        { maxDepth: 4 },
        ...[fc.string({ unit: 'binary' }), whole, fc.boolean(), fc.constant(null)],
        ...[fc.array(tie('any')), fc.dictionary(fc.string({ unit: 'binary' }), tie('any'))],
      ),
    })).any
    await fc.assert(
      fc.property(held, (value) => {
        const text = canonical(value)
        expect(canonical(JSON.parse(text))).toBe(text)
        expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(value)))
      }),
    )
  })
})

describe('the limits of size', () => {
  // The language’s own encoder is the witness
  test('counts bytes as UTF-8 has them', () => {
    for (const sign of ['a', 'é', '₱', '🍰', '\\n']) {
      const bytes = new TextEncoder().encode(sign).length
      const most = `"${sign.repeat(Math.floor(65_534 / bytes))}`.padEnd(
        65_535 - Math.floor(65_534 / bytes) * (bytes - sign.length),
        'a',
      )
      expect(new TextEncoder().encode(`${most}"`).length).toBe(65_536)
      expect(fits(`${most}"`)).toBe(true)
      expect(fits(`${most}a"`)).toBe(false)
    }
  })

  test('takes 16 levels of brackets and no more, and passes over those in a text', () => {
    const nested = (levels: number) => `${'[{"a":'.repeat(levels / 2)}1${'}]'.repeat(levels / 2)}`
    expect(fits(nested(16))).toBe(true)
    expect(fits(`[${nested(16)}]`)).toBe(false)
    expect(fits(`[${'[],'.repeat(40)}{}]`)).toBe(true)
    expect(fits(JSON.stringify(['\\"[', '['.repeat(40)]))).toBe(true)
    expect(fits(`["\\\\",${nested(16)}]`)).toBe(false)
  })
})
