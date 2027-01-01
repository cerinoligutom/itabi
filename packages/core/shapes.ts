// What the parts of an entry can hold. The core and the features describe their kinds with these
import { z } from 'zod'

import { day as realDay, type Day } from './day.ts'
import type { BookId, DeviceId, EntryId } from './id.ts'

// Zod would otherwise build code from text wherever the engine allows it, and check in two ways
z.config({ jitless: true })

/** What can be wrong with an entry: the lines of the table in section 5 of decision 0001, in its order */
export const LINES = [
  'text',
  'amount',
  'day',
  'clock',
  'name',
  'part',
  'list',
  // It names itself, or something later
  'later',
  // The book does not have an account or a currency that it names
  'absent',
  'transfer',
  'count',
  'correction',
  'removal',
] as const
export type Line = (typeof LINES)[number]
export const firstLine = (found: readonly string[]) => LINES.find((line) => found.includes(line))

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

// Whatever names an entry says so with `called`, because the check against the book looks for that. It finds
// it in objects, in lists and in parts that can be left out, and nowhere else
const naming = <Id extends string>(called?: string) =>
  Object.assign(hex(32) as unknown as z.ZodType<Id>, { called })
/** The ID of any entry */
export const entry = naming<EntryId>()
export const entryOrBook = naming<EntryId | BookId>()
/** The ID of an `account`, of a `currency`, or of a kind that a feature has `called` so */
export const entryOf = (called: string) => naming<EntryId>(called)
export const device = hex(32) as unknown as z.ZodType<DeviceId>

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
const currency = entryOf('currency')
/** Money that is never negative */
export const amount = z.object({ currency, minor: whole(0, MOST, 'amount') })
/** What is in an account, which can be below zero */
export const balance = z.object({ currency, minor: whole(-MOST, MOST, 'amount') })

/**
 * Describes a kind: what its `body` holds, and the parts that a correction can set. `called` is the word by
 * which others name an entry of it, such as the `category` of an expense, so that they need not know whose it is.
 */
export const kind = <Body extends z.ZodObject>(
  body: Body,
  correctable: readonly (keyof z.output<Body> & string)[],
  called?: string,
) => Object.assign(body, { correctable: correctable as readonly string[], called })
