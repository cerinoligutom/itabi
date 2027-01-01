import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { bookId, deviceId, entryId, type Random } from './id.ts'

const giving =
  (bytes: Uint8Array): Random =>
  () =>
    bytes
const sixteen = fc.uint8Array({ minLength: 16, maxLength: 16 })

describe.each([
  ['a book', bookId],
  ['a device', deviceId],
  ['an entry', entryId],
])('the ID of %s', (_, make) => {
  test('is the random bytes as lowercase hex', () => {
    const bytes = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255])
    expect(make(giving(bytes))).toBe('000102030405060708090a0b0c0d0eff')
  })

  test('asks the source that is handed in for 128 bits', () => {
    const asked: number[] = []
    make((length) => {
      asked.push(length)
      return new Uint8Array(length)
    })
    expect(asked).toEqual([16])
  })

  test('uses the bytes in order even if the source overrides iteration', () => {
    const bytes = new Uint8Array(16)
    bytes[0] = 255
    Object.defineProperty(bytes, Symbol.iterator, { value: () => bytes.toReversed().values() })
    expect(make(giving(bytes))).toBe('ff000000000000000000000000000000')
  })

  test('keeps every bit', async () => {
    await fc.assert(
      fc.property(sixteen, (bytes) => {
        const id = make(giving(bytes))
        expect(id).toMatch(/^[0-9a-f]{32}$/)
        expect(Uint8Array.from(id.match(/../g) ?? [], (pair) => parseInt(pair, 16))).toEqual(bytes)
      }),
    )
  })

  test.each([
    ['a record with numbered fields', Object.assign({ length: 16 }, new Uint8Array(16))],
    ['16 wider integers', new Uint16Array(16)],
    ['signed bytes', Array.from({ length: 16 }, () => -1)],
    ['numbers above 255', Array.from({ length: 16 }, () => 256)],
    ['fractions', Array.from({ length: 16 }, () => 0.5)],
    ['text', 'abcdefghijklmnop'],
    ['nothing filled in', { length: 16 }],
  ])('is refused from a source that gives %s', (_, bytes) => {
    expect(() => make(giving(bytes as unknown as Uint8Array))).toThrow(RangeError)
  })

  test.each([0, 15, 17])('is refused from a source that gives %i bytes', (length) => {
    expect(() => make(giving(new Uint8Array(length)))).toThrow(RangeError)
  })
})
