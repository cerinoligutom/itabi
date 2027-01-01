import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'

import { day } from './day.ts'

describe('a day', () => {
  test.each(['2027-03-03', '2028-02-29', '2000-02-29', '2027-12-31'])('takes %s', (text) => {
    expect(day(text)).toBe(text)
  })

  test.each([
    '2027-02-29',
    '2100-02-29',
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
    '0000-01-01',
    '2027-3-3',
    '2027-03-03T00:00:00Z',
    '2027-03-03+08:00',
    ' 2027-03-03',
    '',
  ])('refuses “%s”', (text) => {
    expect(() => day(text)).toThrow(RangeError)
  })

  // A pattern would take these by turning them into text first
  test.each([[['2000-02-29']], [{ toString: () => '2000-02-29' }], [20000229], [undefined]])(
    'refuses %j, which is not text',
    (value) => {
      expect(() => day(value as unknown as string)).toThrow(RangeError)
    },
  )

  // The language's own calendar is the witness
  test('is exactly the dates of the calendar', async () => {
    const two = fc.integer({ min: 0, max: 40 }).map((n) => String(n).padStart(2, '0'))
    const year = fc.integer({ min: 1, max: 9999 }).map((n) => String(n).padStart(4, '0'))
    await fc.assert(
      fc.property(year, two, two, (y, m, d) => {
        const text = `${y}-${m}-${d}`
        const date = new Date(`${text}T00:00:00Z`)
        const real = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text)
        if (real) expect(day(text)).toBe(text)
        else expect(() => day(text)).toThrow(RangeError)
      }),
      { numRuns: 1000 },
    )
  })

  test('sorts as text in the order of time', async () => {
    const date = fc.date({
      min: new Date('0001-01-01T00:00:00Z'),
      max: new Date('9999-12-31T00:00:00Z'),
      noInvalidDate: true,
    })
    const written = (at: Date) => day(at.toISOString().slice(0, 10))
    await fc.assert(
      fc.property(date, date, (a, b) => {
        if (written(a) < written(b)) expect(a.getTime()).toBeLessThan(b.getTime())
      }),
    )
  })
})
