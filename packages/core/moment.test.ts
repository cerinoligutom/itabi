import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { compareMoments, momentOfWriting, type Moment } from './moment.ts'
import { changing } from './testing/changing.ts'

const zone = 'Asia/Manila'
const seenAt = (at: number, tick = 0): Moment => ({ at, tick, zone: 'Europe/Berlin' })

describe('comparing moments', () => {
  test('orders by time, then tick, and ignores the zone', () => {
    const first = seenAt(-1, Number.MAX_SAFE_INTEGER)
    const second = seenAt(0)
    const third = seenAt(0, 1)
    expect(compareMoments(first, second)).toBeLessThan(0)
    expect(compareMoments(third, second)).toBeGreaterThan(0)
    expect(compareMoments(third, { ...third, zone })).toBe(0)
  })

  test.each(['at', 'tick', 'zone'])('refuses either moment without its %s', (part) => {
    const broken = { ...seenAt(1000), [part]: undefined }
    expect(() => compareMoments(broken, seenAt(1000))).toThrow(RangeError)
    expect(() => compareMoments(seenAt(1000), broken)).toThrow(RangeError)
  })
})

describe('the moment of writing', () => {
  test('is the clock and the zone of the writer', () => {
    expect(momentOfWriting(1000, zone, [])).toEqual({ at: 1000, tick: 0, zone })
    expect(momentOfWriting(1000, zone, [seenAt(999, 7)])).toEqual({ at: 1000, tick: 0, zone })
  })

  test('comes after what was seen when the clock is behind or level', () => {
    const seen = [seenAt(2000, 1), seenAt(2000, 3), seenAt(1500, 9)]
    expect(momentOfWriting(1000, zone, seen)).toEqual({ at: 2000, tick: 4, zone })
    expect(momentOfWriting(2000, zone, seen)).toEqual({ at: 2000, tick: 4, zone })
  })

  test('holds what was seen, also when each moment comes in the same row', () => {
    function* seen() {
      const row = { at: 2000, tick: 0, zone }
      yield row
      row.at = 1000
      yield row
    }
    expect(momentOfWriting(1500, zone, seen())).toEqual({ at: 2000, tick: 1, zone })
  })

  test.each([
    ['at', 1],
    ['tick', -1],
    ['zone', ''],
  ] as const)('reads what was seen once, with %s turning into %j', (part, later) => {
    const seen = changing(seenAt(2000, 3), part, later)
    expect(momentOfWriting(1500, zone, [seen])).toEqual({ at: 2000, tick: 4, zone })
  })

  test('needs no extra tick if the clock has passed an exhausted counter', () => {
    const seen = [seenAt(999, Number.MAX_SAFE_INTEGER)]
    expect(momentOfWriting(1000, zone, seen)).toEqual({ at: 1000, tick: 0, zone })
  })

  // The places that an entry can have end with a tick of a billion in the last millisecond of 2199
  test('goes to the next millisecond once the ticks are used up, and at the very end takes the last', () => {
    const last = Date.UTC(2200, 0) - 1
    const next = (at: number, tick: number) => momentOfWriting(1000, zone, [seenAt(at, tick)])
    expect(next(2000, 1e9 - 1)).toEqual({ at: 2000, tick: 1e9, zone })
    expect(next(2000, 1e9)).toEqual({ at: 2001, tick: 0, zone })
    expect(next(last - 1, 1e9)).toEqual({ at: last, tick: 0, zone })
    expect(next(last, 1e9 - 1)).toEqual({ at: last, tick: 1e9, zone })
    expect(next(last, 1e9)).toEqual({ at: last, tick: 1e9, zone })
  })

  test.each([[undefined], [5], [['Asia/Manila']]])(
    'takes no zone that is not text, such as %j',
    (bad) => {
      const notText = bad as unknown as string
      expect(() => momentOfWriting(1000, notText, [])).toThrow(RangeError)
      expect(() => momentOfWriting(1000, zone, [{ at: 1, tick: 0, zone: notText }])).toThrow(
        RangeError,
      )
    },
  )

  const moment = fc.record({
    at: fc.integer({ min: 0, max: 50 }),
    tick: fc.nat(3),
    zone: fc.constantFrom(zone, 'Europe/Berlin'),
  })

  test('is strictly after everything seen, and never behind the clock', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), fc.array(moment), (now, seen) => {
        const written = momentOfWriting(now, zone, seen)
        for (const one of seen) expect(compareMoments(written, one)).toBeGreaterThan(0)
        expect(written.at).toBeGreaterThanOrEqual(now)
      }),
    )
  })

  test('keeps rising on one phone whose clock is set back', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 50 })), (clock) => {
        const written: Moment[] = []
        for (const now of clock) written.push(momentOfWriting(now, zone, written))
        expect(written.toSorted(compareMoments)).toEqual(written)
        expect(new Set(written.map(({ at, tick }) => `${at} ${tick}`)).size).toBe(clock.length)
      }),
    )
  })

  test.each([
    [1.5, zone, []],
    [Number.NaN, zone, []],
    [Number.MAX_SAFE_INTEGER + 1, zone, []],
    [1000, '', []],
    [1000, zone, [seenAt(Number.NaN)]],
    [1000, zone, [seenAt(900), seenAt(500, 0.5)]],
    [1000, zone, [seenAt(900, Number.MAX_SAFE_INTEGER + 1)]],
    [1000, zone, [seenAt(2000, -1)]],
  ])('is refused for %s in “%s” after %j', (now, where, seen) => {
    expect(() => momentOfWriting(now, where, seen)).toThrow(RangeError)
  })
})
