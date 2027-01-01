import type { z } from 'zod'

import { canonical, fits, isRecord } from './json.ts'
import { frame, KINDS, namesIn, written } from './kinds.ts'
import type { Entry, Kinds, Written } from './kinds.ts'
import { LINES, type Line } from './shapes.ts'

/** What a text turned out to be. Whatever that is, the text is kept as it came */
export type Reading<Features extends Kinds = {}> = {
  /** Letter for letter as it came. This is what gets stored and locked again, never the rest */
  readonly text: string
  /** All that could be read, known or not, even if the entry cannot be right */
  readonly raw?: Readonly<Record<string, unknown>>
  /** Its place in the order, if it has one */
  readonly written?: Written
} & (
  | { readonly state: 'right'; readonly entry: Entry<Features>; readonly written: Written }
  /** Cannot be right. It never counts, and the app says so */
  | { readonly state: 'wrong'; readonly line: Line }
  /** Names something in `must` that this version does not know. It never counts, and something is missing */
  | { readonly state: 'missing' }
  /** Has a higher form. The same, and only an update ends it */
  | { readonly state: 'newer' }
  /** Of a kind that this version does not know. It never counts, and the app says nothing */
  | { readonly state: 'unknown' }
)

// What a value holds as its description has it, or the first line of the table that it breaks
const check = <Held>(as: z.ZodType<Held>, value: unknown): { line: Line } | { held: Held } => {
  // A part that is missing or holds something else has no message of its own
  const result = as.safeParse(value, { error: () => 'part' })
  if (result.success) return { held: result.data }
  const found = result.error.issues.map(({ message }) => message)
  return { line: LINES.find((line) => found.includes(line)) ?? 'part' }
}

// Whether null stands anywhere but right inside `set`. It makes no copy, because one can lose the name `__proto__`
const holdsNull = (value: unknown, set: unknown): boolean =>
  typeof value === 'object' &&
  (value === null ||
    Object.values(value).some((held) => (held !== null || value !== set) && holdsNull(held, set)))

// Points 1 to 4 of section 1. null may stand only right inside the `set` of a `body`
const isWrittenRight = (value: unknown, text: string): boolean => {
  try {
    if (canonical(value) !== text) return false
  } catch {
    return false
  }
  const set = isRecord(value) && isRecord(value.body) ? value.body.set : undefined
  return !holdsNull(value, isRecord(set) ? set : undefined)
}

/**
 * Reads one text by itself. Whether it fits the rest of the book is not checked here. `features` holds the
 * kinds of all features. An app that leaves one out would keep its entries in silence, so there is no default.
 */
export const readEntry = <Features extends Kinds>(
  text: string,
  features: Features,
): Reading<Features> => {
  // The order of these steps is part of the form: what stops an entry first decides what it is
  const wrong = { text, state: 'wrong', line: 'text' } as const
  let value: unknown
  try {
    if (!fits(text)) return wrong
    value = JSON.parse(text)
  } catch {
    return wrong
  }
  const raw = isRecord(value) ? value : {}
  if (Number.isSafeInteger(raw.form) && Number(raw.form) > 1) return { text, state: 'newer' }
  if (!isWrittenRight(value, text)) return { ...wrong, raw }

  const place = raw.form === 1 ? written.safeParse(raw.written).data : undefined
  const read = { text, raw, ...(place && { written: place }) }
  const outside = check(frame, value)
  if ('line' in outside) return { ...read, state: 'wrong', line: outside.line }
  const { body, kind, must } = outside.held
  const kinds: Kinds = { ...features, ...KINDS }
  if (must) {
    const names = namesIn(kinds)
    if (!must.every((name) => names.has(name))) return { ...read, state: 'missing' }
  }
  const as = Object.hasOwn(kinds, kind) ? kinds[kind] : undefined
  if (!as) return { ...read, state: 'unknown' }
  const inside = check(as, body)
  if ('line' in inside) return { ...read, state: 'wrong', line: inside.line }
  const entry = { ...outside.held, body: inside.held } as Entry<Features>
  return { ...read, state: 'right', entry, written: entry.written }
}

/**
 * The text of a new entry. Refuses one that cannot be right by itself, and any part or word that this
 * version would not read back. No message says what was in it.
 */
export const writeEntry = <Features extends Kinds>(
  entry: Entry<Features>,
  features: Features,
): string => {
  const text = canonical(entry)
  const read = readEntry(text, features)
  if (read.state === 'wrong') throw new RangeError(`an entry that cannot be right: ${read.line}`)
  if (read.state !== 'right' || canonical(read.entry) !== text) {
    throw new RangeError('an entry with something that this version does not know')
  }
  return text
}
