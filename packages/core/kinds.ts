import { z } from 'zod'

import type { EntryId } from './id.ts'
import { isRecord } from './json.ts'
import * as shapes from './shapes.ts'

/** Describes kinds by name. `shapes.kind()` makes each one */
export type Kinds = Readonly<
  Record<string, z.ZodObject & { correctable: readonly string[]; called: string | undefined }>
>

const { amount, balance, BILLION, entry, entryOf, kind, list, oneOf, text, whole, word } = shapes

// Values under any names, handed back as they came. The objects of Zod would pass over the name `__proto__`
const anything = z.custom<Readonly<Record<string, unknown>>>(isRecord)
const entries = Object.assign(
  z.custom<Readonly<Record<string, EntryId>>>(
    (held) => isRecord(held) && Object.values(held).every((one) => entry.safeParse(one).success),
  ),
  { called: undefined },
)

const account = entryOf('account')
const log = {
  account,
  alike: list(entry).optional(),
  amount,
  // The core does not know which feature has categories
  category: entryOf('category').optional(),
  day: shapes.day,
  name: text(200).optional(),
  note: text(2000).optional(),
}
const LOG = ['account', 'amount', 'category', 'day', 'name', 'note'] as const

/** The kinds of phase 0 that belong to the core, as section 3 of decision 0001 has them */
export const KINDS = {
  currency: kind(z.object({ code: text(12), decimals: whole(0, 8), symbol: text(12) }), []),
  account: kind(z.object({ balance, name: text(200), type: oneOf('hand', 'debit') }), [
    'balance',
    'name',
    'type',
  ]),
  expense: kind(z.object(log), LOG),
  income: kind(z.object(log), LOG),
  transfer: kind(
    z
      .object({
        alike: log.alike,
        amount,
        day: log.day,
        fee: z.object({ amount, category: log.category }).optional(),
        from: account,
        note: log.note,
        to: account,
      })
      .refine(({ from, to }) => from !== to, 'transfer')
      .refine((held) => !held.fee || held.fee.amount.currency === held.amount.currency, 'transfer'),
    ['amount', 'day', 'fee', 'from', 'note', 'to'],
  ),
  count: kind(
    z.object({
      account,
      amount: balance,
      before: entry,
      gap: oneOf('everyday', 'other'),
      knew: list(entry),
    }),
    ['amount', 'gap'],
  ),
  // What `set` may hold depends on the kind of the entry in `of`, so that is checked with the book
  correct: kind(z.object({ of: shapes.entryOrBook, set: anything, was: entries }), []),
  remove: kind(
    z
      .object({
        fixes: list(entry).optional(),
        of: entry,
        saw: list(entry),
        stays: entry.optional(),
      })
      .refine(({ of, saw }) => saw.includes(of), 'removal'),
    [],
  ),
  putback: kind(z.object({ of: entry }), []),
  answer: kind(
    z
      .object({
        about: list(entry, 1),
        day: entry.optional(),
        says: oneOf('before', 'after', 'two', 'mine', 'leave', 'wait', 'yes', 'no', 'skip'),
      })
      .refine(({ day, says }) => day || (says !== 'before' && says !== 'after'), 'part'),
    [],
  ),
  device: kind(
    z.object({
      device: shapes.device,
      key: shapes.hex(64),
      name: text(200),
      number: whole(1, BILLION),
      role: oneOf('owner', 'none'),
      version: whole(1, BILLION),
    }),
    [],
  ),
  switch: kind(z.object({ features: list(word, 1), on: z.boolean() }), []),
} satisfies Kinds

/** What a correction can set of the book itself. Nothing else writes it */
export const BOOK = kind(z.object({ main: entryOf('currency').optional() }), ['main'])

const moment = whole(shapes.FIRST, shapes.LAST, 'clock')
export const written = z.object({
  at: moment,
  clock: moment,
  number: whole(1, BILLION, 'clock'),
  offset: whole(-1440, 1440, 'clock'),
  tick: whole(0, BILLION, 'clock'),
  zone: text(60, 'clock'),
})
export type Written = z.output<typeof written>

/** What every entry holds */
export const frame = z
  .object({
    body: anything,
    by: shapes.device,
    form: z.literal(1),
    kind: word,
    must: list(word, 1).optional(),
    written,
  })
  .refine((held) => held.kind !== 'device' || held.must === undefined, 'part')

type Of<Known extends Kinds> = {
  [Kind in keyof Known & string]: Omit<z.output<typeof frame>, 'body' | 'kind'> & {
    kind: Kind
    body: z.output<Known[Kind]>
  }
}[keyof Known & string]
/** An entry of the core, or of a feature whose kinds are given. What this version does not know is not in it */
export type Entry<Features extends Kinds = {}> = Of<typeof KINDS> | Of<Features>

/** The role that the record of a device gives. Undefined is one that this version does not know: it allows nothing */
export const roleIn = ({ role, version }: z.output<typeof KINDS.device>) =>
  version === 1 ? role : undefined

/** All that `must` can name: a kind, `kind.part`, `kind.part=word`, or `entry.part` for a part of every entry */
export const namesIn = (kinds: Kinds): Set<string> => {
  const names = Object.keys(frame.shape).map((part) => `entry.${part}`)
  for (const [kind, { shape }] of Object.entries(kinds)) {
    names.push(kind)
    for (const [part, held] of Object.entries(shape)) {
      names.push(`${kind}.${part}`)
      const inside: object = held instanceof z.ZodOptional ? held.unwrap() : held
      if ('words' in inside) {
        for (const one of inside.words as string[]) names.push(`${kind}.${part}=${one}`)
      }
    }
  }
  return new Set(names)
}
