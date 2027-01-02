import { order } from './book.ts'
import type { Day } from './day.ts'
import type { DeviceId, EntryId } from './id.ts'
import type { Kinds, Written } from './kinds.ts'
import { listed, setterOf, type Journal } from './merge.ts'
import { exact, money, total, type Money, type Sum } from './money.ts'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** Two clocks can differ by that much */
const SLACK = 20 * MINUTE
/** The furthest that a day can start before its midnight in UTC, or end after it, and the slack */
const FAR = 2 * DAY + SLACK

/**
 * Numbers the stretches in which a device wrote on without a break. Two entries are of one and the same phone if
 * they have the same one. An entry whose number arrived twice has none, and ends the one before it.
 */
export const stretchesIn = (
  checked: Journal['checked'],
  labels: ReadonlyMap<EntryId, DeviceId>,
): Map<EntryId, number> => {
  type Placed = { id: EntryId; written: Written }
  const devices = new Map<unknown, Map<number, Placed[]>>()
  for (const [id, { raw, written }] of checked) {
    if (!written) continue
    const device = labels.get(id) ?? raw?.by
    const numbers = devices.get(device) ?? new Map<number, Placed[]>()
    devices.set(device, numbers)
    listed(numbers, written.number).push({ id, written })
  }
  const stretches = new Map<EntryId, number>()
  let stretch = 0
  for (const numbers of devices.values()) {
    let last: Placed | undefined
    for (const [number, [one, twin]] of [...numbers].sort(([a], [b]) => a - b)) {
      if (!one || twin) continue
      const goesOn =
        last?.written.number === number - 1 && order(last.written, last.id, one.written, one.id) < 0
      if (!goesOn) stretch++
      stretches.set(one.id, stretch)
      last = one
    }
  }
  return stretches
}

/** What a purchase, an income or one side of a transfer does to an account */
export type Move = {
  readonly id: EntryId
  readonly written: Written
  /** Below zero for what leaves the account. A fee is part of it */
  readonly amount: Money
  readonly day: Day
  /** When its day starts in UTC */
  readonly midnight: number
  /** The entry that set its day */
  readonly setter: EntryId
  readonly set: Written
}

/** By account and in the order. What only goes wrong together is in `apart` instead */
export const movesIn = (journal: Journal): { moves: Map<EntryId, Move[]>; apart: Set<EntryId> } => {
  const moves = new Map<EntryId, Move[]>()
  const apart = new Set<EntryId>()
  const { entries } = journal
  for (const [id, { isThere, now }] of entries) {
    if (!isThere) continue
    if (now.kind !== 'expense' && now.kind !== 'income' && now.kind !== 'transfer') continue
    const { amount, day } = now.body
    const { currency } = amount
    const sides: [EntryId, number][] = []
    let fits = true
    if (now.kind === 'transfer') {
      const { from, to, fee } = now.body
      sides.push([from, -amount.minor - (fee?.amount.minor ?? 0)], [to, amount.minor])
      fits = from !== to && (!fee || fee.amount.currency === currency)
    } else sides.push([now.body.account, now.kind === 'income' ? amount.minor : -amount.minor])
    for (const [account] of sides) {
      const held = entries.get(account)?.now
      if (held?.kind !== 'account' || held.body.balance.currency !== currency) fits = false
    }
    if (!fits) {
      apart.add(id)
      continue
    }
    const setter = setterOf(journal, id, 'day')!
    const set = entries.get(setter)!.now.written
    const midnight = Date.parse(day)
    for (const [account, minor] of sides) {
      const own = { id, written: now.written, amount: money(minor, currency) }
      listed(moves, account).push({ ...own, day, midnight, setter, set })
    }
  }
  return { moves, apart }
}

/** A count, or an account as its own first count */
export type Count = {
  readonly id: EntryId
  readonly account: EntryId
  readonly written: Written
  readonly amount: Money
  readonly knew: ReadonlySet<EntryId>
  readonly isThere: boolean
  /** The one that it builds on, also if that was taken out. Only an account has none */
  readonly before: Count | undefined
}

/** The last count of each account, and through it those that it builds on */
export const lastCountsIn = (entries: Journal['entries']): Map<EntryId, Count> => {
  const counts = new Map<EntryId, Count>()
  for (const [id, { isThere, now }] of entries) {
    const { written } = now
    if (now.kind === 'account') {
      const first = { id, account: id, written, amount: now.body.balance, knew: new Set<EntryId>() }
      counts.set(id, { ...first, isThere: true, before: undefined })
    } else if (now.kind === 'count') {
      const { account, amount, before, knew } = now.body
      // What it names is earlier. If that leads nowhere, or to another account, its own account comes before it
      const named = counts.get(before)
      const own = named?.account === account ? named : counts.get(account)
      const one = { id, account, written, amount, knew: new Set(knew), isThere }
      counts.set(id, { ...one, before: own })
    }
  }
  const builtOn = new Set<Count>()
  for (const { isThere, before } of counts.values()) {
    for (let one = isThere && before; one && !builtOn.has(one); one = one.before) builtOn.add(one)
  }
  const lasts = new Map<EntryId, Count>()
  for (const one of counts.values()) {
    if (!one.isThere || builtOn.has(one)) continue
    const last = lasts.get(one.account)
    if (!last || one.written.clock >= last.written.clock) lasts.set(one.account, one)
  }
  return lasts
}

const keyOf = (ids: readonly EntryId[], day: EntryId) => [...ids.toSorted(), day].join(' ')

/** What the answers say that came first, by what they are about and the entry that had set the day */
export const answersIn = (entries: Journal['entries']): Map<string, 'before' | 'after'> => {
  const answers = new Map<string, 'before' | 'after'>()
  for (const { isThere, now } of entries.values()) {
    if (!isThere || now.kind !== 'answer') continue
    const { about, day, says } = now.body
    if (day && (says === 'before' || says === 'after')) answers.set(keyOf(about, day), says)
  }
  return answers
}

/** Whether a move is already in a count, as rule 6 of decision 0001 has it. Undefined if nobody has settled it */
export const isIn = (
  { id, written, midnight, setter, set }: Move,
  count: Count,
  stretches: ReadonlyMap<EntryId, number>,
  answers: ReadonlyMap<string, 'before' | 'after'>,
): boolean | undefined => {
  if (count.knew.has(setter)) return true
  const { clock, offset, number } = count.written
  const passed = set.clock + set.offset * MINUTE - midnight
  // Written right after midnight, so it may have been the day before by another clock
  const first = passed >= 0 && passed < SLACK ? midnight - DAY : midnight
  const start = first - Math.max(set.offset, offset) * MINUTE
  const end = midnight + DAY - Math.min(set.offset, offset) * MINUTE
  if (start >= clock + SLACK) return false
  const stretch = stretches.get(id)
  const isOnePhone = stretch !== undefined && stretch === stretches.get(count.id)
  const isBefore = isOnePhone
    ? end <= clock || written.number < number
    : Math.min(end, written.clock) + SLACK <= clock
  if (isBefore) return true
  const says = answers.get(keyOf([id, count.id], setter))
  return says && says === 'before'
}

/**
 * Says what a count has beyond all the moves that are in it. Only the days near a count need a look at each move,
 * because a book can have thousands of both.
 */
const beyondOf = (moves: readonly Move[], isInside: (move: Move, count: Count) => unknown) => {
  const byDay = moves.toSorted((a, b) => a.midnight - b.midnight)
  const bySetter = new Map(byDay.map((move) => [move.setter, move]))
  const sums = [0n]
  for (const { amount } of byDay) sums.push(sums.at(-1)! + BigInt(amount.minor))

  return (count: Count): bigint => {
    const { clock } = count.written
    let at = 0
    for (let end = byDay.length; at < end;) {
      const middle = (at + end) >> 1
      if (byDay[middle]!.midnight + FAR <= clock) at = middle + 1
      else end = middle
    }
    // Up to here, every day was over long before the count
    let rest = BigInt(count.amount.minor) - sums[at]!
    for (let move = byDay[at]; move && move.midnight - FAR < clock; move = byDay[++at]) {
      if (isInside(move, count)) rest -= BigInt(move.amount.minor)
    }
    // And what begins long after it is in only if the count lists it
    for (const setter of count.knew) {
      const move = bySetter.get(setter)
      if (move && move.midnight - FAR >= clock) rest -= BigInt(move.amount.minor)
    }
    return rest
  }
}

export type Balance = {
  /** The last count, or the account if there is none. The balance starts from it */
  readonly last: EntryId
  readonly amount: Sum
  /**
   * All that is in the amount, also where that is too large. In `knew`, a new count lists the `setter` of each one
   * whose purchase itself was written in the last three days, by `written.clock`.
   */
  readonly moves: readonly Move[]
  /** The unexplained part of the last count, and of each that it builds on and that is there */
  readonly unexplained: ReadonlyMap<EntryId, Sum>
}
export type Question =
  /** Whether an entry came before or after the last count. The answer names `day`, the entry that set its day */
  | { asks: 'count'; entry: EntryId; count: EntryId; day: EntryId }
  /** An entry that only goes wrong together: one account on both sides, or an amount in another currency */
  | { asks: 'apart'; entry: EntryId }
export type Balances = {
  /** Each account in sight. One that was taken out is, while something that is there still uses it */
  readonly accounts: ReadonlyMap<EntryId, Balance>
  /** Each currency in sight. One that was taken out is, while an account in sight has it */
  readonly currencies: ReadonlySet<EntryId>
  readonly questions: readonly Question[]
}

/** What is in sight, in the order */
const inSight = (entries: Journal['entries']) => {
  const used = new Set<unknown>()
  for (const [id, { isThere, now }] of entries) {
    if (!isThere) continue
    used.add(id)
    // Also of the kinds of a feature
    const body: Readonly<Record<string, unknown>> = now.body
    used.add(body.account).add(body.from).add(body.to)
  }
  const accounts = new Map<EntryId, EntryId>()
  for (const [id, { now }] of entries) {
    if (now.kind === 'account' && used.has(id)) accounts.set(id, now.body.balance.currency)
  }
  const held = new Set(accounts.values())
  const currencies = new Set<EntryId>()
  for (const [id, { isThere, now }] of entries) {
    if (now.kind === 'currency' && (isThere || held.has(id))) currencies.add(id)
  }
  return { accounts, currencies }
}

/** What counts towards a balance. `isIn` says whether the last count has it already, and is undefined while the app asks */
export type Part = {
  readonly amount: Money
  readonly day: Day
  readonly isIn?: boolean | undefined
}

/** Adds up a balance as rule 5 has it: what the last count says, and what is not in it up to the day on screen */
export const addUp = <One extends Part>(
  counted: Money,
  parts: Iterable<One>,
  day: Day,
): { amount: Sum; held: One[] } => {
  const held: One[] = []
  const sums: Sum[] = [counted]
  for (const one of parts) {
    if (!one.isIn && one.day > day) continue
    held.push(one)
    if (!one.isIn) sums.push(one.amount)
  }
  return { amount: total(sums, counted.currency), held }
}

/** What is known of an account, whatever the day on screen is */
export type Standing = {
  readonly last: Count
  readonly parts: readonly (Part & { readonly move: Move })[]
  readonly unexplained: Balance['unexplained']
}
export type Standings = Omit<Balances, 'accounts'> & {
  readonly accounts: ReadonlyMap<EntryId, Standing>
  /** The entries that only go wrong together. They are in no sum */
  readonly apart: ReadonlySet<EntryId>
}

/**
 * All of a balance that does not depend on a day, as rules 5, 6 and 8 of decision 0001 have it, from what merge()
 * gave. `labels` has the device in the label of each entry, at least of those whose text names none. Such an entry
 * never counts, but its number is part of what its device wrote.
 */
export const standingsIn = <Features extends Kinds>(
  merged: Journal<Features>,
  labels: ReadonlyMap<EntryId, DeviceId>,
): Standings => {
  const journal = merged as unknown as Journal
  const { entries, checked } = journal
  const { moves, apart } = movesIn(journal)
  const lasts = lastCountsIn(entries)
  const stretches = stretchesIn(checked, labels)
  const answers = answersIn(entries)
  const sight = inSight(entries)

  const isInside = (move: Move, count: Count) => isIn(move, count, stretches, answers)

  const questions: Question[] = [...apart].map((entry) => ({ asks: 'apart', entry }))
  const accounts = new Map<EntryId, Standing>()
  for (const [account, currency] of sight.accounts) {
    const own = moves.get(account) ?? []
    const last = lasts.get(account)!
    const parts = own.map((move) => {
      const { amount, day } = move
      return { amount, day, isIn: isInside(move, last), move }
    })
    for (const { isIn: settled, move } of parts) {
      if (settled !== undefined) continue
      questions.push({ asks: 'count', entry: move.id, count: last.id, day: move.setter })
    }

    const beyond = beyondOf(own, isInside)
    const unexplained = new Map<EntryId, Sum>()
    let here = last
    let rest = beyond(last)
    for (let one = last.before; one; one = one.before) {
      if (!one.isThere) continue
      // From one count to the next, what nobody explains is what this grows by
      const before = beyond(one)
      unexplained.set(here.id, exact(rest - before, currency))
      here = one
      rest = before
    }
    accounts.set(account, { last, parts, unexplained })
  }
  return { accounts, currencies: sight.currencies, questions, apart }
}

/** What is in each account on a day. standingsIn() says what it needs */
export const balancesOn = <Features extends Kinds>(
  merged: Journal<Features>,
  day: Day,
  labels: ReadonlyMap<EntryId, DeviceId>,
): Balances => {
  const { accounts, currencies, questions } = standingsIn(merged, labels)
  const balances = new Map<EntryId, Balance>()
  for (const [account, { last, parts, unexplained }] of accounts) {
    const { amount, held } = addUp(last.amount, parts, day)
    balances.set(account, {
      last: last.id,
      amount,
      moves: held.map(({ move }) => move),
      unexplained,
    })
  }
  return { accounts: balances, currencies, questions }
}
