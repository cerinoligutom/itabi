import { z } from 'zod'

import { check, type Reading } from './entry.ts'
import type { BookId, EntryId } from './id.ts'
import { isRecord } from './json.ts'
import { BOOK, KINDS, type Kinds, type Written } from './kinds.ts'
import { compareMoments } from './moment.ts'
import { firstLine, type Line } from './shapes.ts'

type Right<Features extends Kinds> = Extract<Reading<Features>, { state: 'right' }>
/** What a text is in its book. One that is right by itself either counts there, or cannot be right after all */
export type Checked<Features extends Kinds = {}> =
  | Exclude<Reading<Features>, { state: 'right' }>
  /** A name that leads nowhere is left out of `entry`, or is null in the `set` of a correction */
  | (Omit<Right<Features>, 'state'> & { readonly state: 'counts' })
  /** Of a feature that was switched off. It never counts, and the app says and asks nothing about it */
  | (Pick<Reading, 'text' | 'raw' | 'written'> & { readonly state: 'stopped' })

export const LOGS: readonly unknown[] = ['expense', 'income', 'transfer']
/** They settle who may write. These may name something later, because a lost phone can claim any time */
export const ANY_TIME: readonly unknown[] = ['wait', 'yes', 'no', 'skip']

const isOfCore = (called: string) => Object.hasOwn(KINDS, called)

/** Which of two entries is later. None are equal, because no two have one ID */
export const order = (a: Written, one: EntryId, b: Written, other: EntryId): number =>
  compareMoments(a, b) || (one < other ? -1 : one > other ? 1 : 0)

/** Says whether a name holds. `called` is what it has to lead to, if not to just any entry */
type Keep = (name: EntryId, called: string | undefined) => boolean

// Shows `keep` every name in a value, and leaves out those that do not hold. Of one that is wrong, only the names matter
const sift = (as: unknown, held: unknown, keep: Keep): unknown => {
  if (as instanceof z.ZodOptional) return held === undefined ? held : sift(as.unwrap(), held, keep)
  if (as instanceof z.ZodObject && isRecord(held)) {
    const parts = Object.entries(held)
    return Object.fromEntries(parts.map(([part, one]) => [part, sift(as.shape[part], one, keep)]))
  }
  if (as instanceof z.ZodArray && Array.isArray(held)) {
    return held.map((one) => sift(as.element, one, keep)).filter((one) => one !== undefined)
  }
  if (typeof as !== 'object' || as === null || !('called' in as)) return held
  const called = as.called as string | undefined
  // Only `was` is one of a kind: it has a name under each of its parts, and a list in its place has none
  const parts = isRecord(held) ? Object.values(held) : []
  const names = (as instanceof z.ZodCustom ? parts : [held]) as EntryId[]
  return names.map((name) => keep(name, called)).every(Boolean) ? held : undefined
}

/**
 * Checks what readEntry() gave, by the IDs of the entries, against each other. The order of arrival has no say.
 * Leave out what was turned away, waits or was refused, because that is treated as absent. What a `switch` stops
 * comes in as `stopped`, and what was taken out is not looked at here. When more arrives, this starts again from
 * what readEntry() gave. Those that count stand in the result in their order.
 */
export const checkBook = <Features extends Kinds>(
  readings: ReadonlyMap<EntryId, Reading<Features>>,
  book: BookId,
  features: Features,
  stopped: ReadonlySet<EntryId> = new Set(),
): Map<EntryId, Checked<Features>> => {
  const kinds: Kinds = { ...features, ...KINDS }
  const checked = new Map<EntryId, Checked>()
  const right: { id: EntryId; reading: Right<{}> }[] = []
  for (const [id, reading] of readings as ReadonlyMap<EntryId, Reading>) {
    const { text, raw, written } = reading
    if (stopped.has(id)) checked.set(id, { text, raw, written, state: 'stopped' })
    else if (reading.state === 'right') right.push({ id, reading })
    else checked.set(id, reading)
  }

  const counting = (id: EntryId | BookId) => {
    const found = checked.get(id as EntryId)
    return found?.state === 'counts' ? found.entry : undefined
  }
  const leadsTo = (name: EntryId, called: string): boolean => {
    const found = counting(name)
    // Only the core has accounts and currencies, whatever a feature calls its own
    return !!found && (isOfCore(called) ? found.kind : kinds[found.kind]?.called) === called
  }

  const checkEntry = (id: EntryId, { entry, ...reading }: Right<{}>): Checked => {
    const lines: Line[] = []
    const anyTime = entry.kind === 'answer' && ANY_TIME.includes(entry.body.says)
    const keep: Keep = (name, called) => {
      const place = readings.get(name)?.written
      const isLater = !anyTime && !!place && order(place, name, entry.written, id) > 0
      if (name === id || isLater) lines.push('later')
      if (called === undefined || leadsTo(name, called)) return true
      // Nothing adds up without an account and a currency. Any other name just names nothing
      if (isOfCore(called)) lines.push('absent')
      return false
    }

    // In the `of` of a correction, the ID of the book means the book, even if an entry has the same one
    const ofBook = entry.kind === 'correct' && entry.body.of === book
    let body = sift(kinds[entry.kind], ofBook ? { was: entry.body.was } : entry.body, keep)
    if (entry.kind === 'correct') {
      const { of, set } = entry.body
      const target = ofBook ? undefined : counting(of)
      const as: Kinds[string] | undefined = ofBook ? BOOK : target && kinds[target.kind]
      const currency =
        target?.kind === 'account'
          ? target.body.balance.currency
          : target?.kind === 'count' && target.body.amount.currency
      // Each part by itself. One that is not known is passed over, and with nothing to work on, so are all
      const checkPart = (part: string, value: unknown): unknown => {
        const inside = as && Object.hasOwn(as.shape, part) ? as.shape[part] : undefined
        if (!as || !inside) return value
        const empties = value === null && inside instanceof z.ZodOptional
        if (!as.correctable.includes(part) || (value === null && !empties)) lines.push('correction')
        if (value === null) return value
        const result = check<unknown>(inside as z.ZodType, value)
        if ('line' in result) {
          lines.push(result.line)
          // A wrong value can still name something later
          sift(inside, value, keep)
          return value
        }
        const { held } = result
        if (currency && isRecord(held) && held.currency !== currency) lines.push('correction')
        // An unknown word stays undefined, as it does in any other entry
        return held === undefined ? held : (sift(inside, held, keep) ?? null)
      }
      const parts = Object.entries(set).map(([part, value]) => [part, checkPart(part, value)])
      body = { ...entry.body, set: Object.fromEntries(parts) }
    } else if (entry.kind === 'count') {
      const account = counting(entry.body.account)
      const { currency } = entry.body.amount
      if (account?.kind === 'account' && account.body.balance.currency !== currency)
        lines.push('count')
    } else if (entry.kind === 'remove' && entry.body.stays) {
      const { of, saw } = entry.body
      // What has not arrived, or cannot be read, has no `raw` and is not judged
      const isOther = (name: EntryId): boolean => {
        const raw = readings.get(name)?.raw
        return !!raw && !(raw.kind === 'putback' && isRecord(raw.body) && raw.body.of === of)
      }
      const raw = readings.get(of)?.raw
      if ((raw && !LOGS.includes(raw.kind)) || saw.some((name) => name !== of && isOther(name)))
        lines.push('removal')
    }

    // A name of something later comes before all else, even before what stands above it in the table
    const line = lines.includes('later') ? 'later' : firstLine(lines)
    if (line) return { ...reading, state: 'wrong', line }
    return { ...reading, state: 'counts', entry: { ...entry, body } as typeof entry }
  }

  // Whatever an entry needs is earlier, so one pass in their order is enough
  right.sort((a, b) => order(a.reading.written, a.id, b.reading.written, b.id))
  for (const { id, reading } of right) checked.set(id, checkEntry(id, reading))
  return checked as Map<EntryId, Checked<Features>>
}
