// What the parts of an entry can hold. The core and the features describe their kinds with these
import { z } from 'zod'

import { day as realDay, type Day } from './day.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'
import { isRecord } from './json.ts'

// Zod would otherwise build code from text wherever the engine allows it, and check in two ways
z.config({ jitless: true })

/** What can be wrong with an entry by itself: lines of the table in section 5 of decision 0001, in its order */
export const LINES = [
  'text',
  'amount',
  'day',
  'clock',
  'name',
  'part',
  'list',
  'transfer',
  'removal',
] as const
export type Line = (typeof LINES)[number]

export const BILLION = 1_000_000_000
/** The first and the last millisecond that an entry can name: from 2000 to the end of 2199, in UTC */
export const FIRST = Date.UTC(2000, 0)
export const LAST = Date.UTC(2200, 0) - 1

export const whole = (least: number, most: number, line: Line = 'part') =>
  z.int().min(least, line).max(most, line)

/** Text of 1 up to so many characters. Most emoji are two, as in `.length`, but one in the limits that Zod has */
export const text = (most: number, line: Line = 'name') =>
  z.string().refine((held) => held.length >= 1 && held.length <= most, line)
export const word = text(100)

/** One of a few words. Any other is passed over and reads as undefined. `must` can name each of them */
export const oneOf = <Word extends string>(...words: Word[]) =>
  Object.assign(
    word.transform((held) => words.find((one) => one === held)),
    { words },
  )

export const hex = (length: number) => z.string().regex(new RegExp(`^[0-9a-f]{${length}}$`))
export const entry = hex(32) as unknown as z.ZodType<EntryId>
export const entryOrBook = hex(32) as unknown as z.ZodType<EntryId | BookId>
export const device = hex(32) as unknown as z.ZodType<DeviceId>

/** Values under any names. It hands back what came, because the objects of Zod pass over the name `__proto__` */
export const named = <Held>(as: z.ZodType<Held>) =>
  z.custom<Readonly<Record<string, Held>>>(
    (held) => isRecord(held) && Object.values(held).every((one) => as.safeParse(one).success),
  )

const isDay = (held: string): boolean => {
  try {
    return realDay(held) >= '1900-01-01' && held <= '2199-12-31'
  } catch {
    return false
  }
}
export const day = z.string().refine(isDay, 'day') as unknown as z.ZodType<Day>

/** In order, and none twice */
export const list = <Item extends string>(item: z.ZodType<Item>, least = 0) =>
  z
    .array(item)
    .refine(
      (held) => held.length >= least && held.every((one, at) => at === 0 || held[at - 1]! < one),
      'list',
    )

const MOST = 999_999_999_999_999
/** Money that is never negative */
export const amount = z.object({ currency: entry, minor: whole(0, MOST, 'amount') })
/** What is in an account, which can be below zero */
export const balance = z.object({ currency: entry, minor: whole(-MOST, MOST, 'amount') })
