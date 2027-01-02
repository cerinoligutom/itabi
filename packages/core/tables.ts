import { standingsIn, type Standings } from './balances.ts'
import type { DeviceId, EntryId } from './id.ts'
import type { Kinds } from './kinds.ts'
import type { Journal, Merged } from './merge.ts'

type Plain = string | number | boolean | null | readonly Plain[] | Row
/**
 * Plain data, so that it can be stored and compared. An amount always stands beside its currency. A part that is
 * undefined is left out, and fillTables() refuses whatever else would come back from a store as something else.
 */
export type Row = { readonly [part: string]: Plain | undefined }
type Rows = ReadonlyMap<string, Row>

/** All that a table is filled from */
export type Book<Features extends Kinds = {}> = {
  readonly journal: Journal<Features>
  readonly standings: Standings
}
/**
 * A table that the app reads, filled anew from the whole book. Its rows stand under a key that no two of them share.
 * None depends on the day on screen, because that changes without an entry. The name of a feature's table starts
 * with its folder, like its kinds do.
 */
export type Table = { readonly name: string; readonly rows: (book: Book) => Rows }

/** A table of a feature. Its function also sees the kinds of that feature, which fillTables() passes on unseen */
export const tableOf = <Features extends Kinds>(
  name: string,
  rows: (book: Book<Features>) => Rows,
): Table => ({ name, rows: rows as unknown as Table['rows'] })

/** What a row says of any entry, besides what the person typed */
const frameOf = ({ isThere, now: { by, written } }: Merged) => ({ isThere, by, written })

/** All that the book has, also what was taken out, because something else can still name it */
const accounts = ({ journal, standings }: Book) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, one] of journal.entries) {
    const { kind, body } = one.now
    if (kind !== 'account') continue
    rows.set(id, { ...body, ...frameOf(one), isInSight: standings.accounts.has(id) })
  }
  return rows
}

const currencies = ({ journal, standings }: Book) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, one] of journal.entries) {
    const { kind, body } = one.now
    if (kind !== 'currency') continue
    rows.set(id, { ...body, ...frameOf(one), isInSight: standings.currencies.has(id) })
  }
  return rows
}

/** The expenses, incomes and transfers, as they stand now. One that only goes wrong together is in no sum */
const entries = ({ journal, standings }: Book) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, one] of journal.entries) {
    const { kind, body } = one.now
    if (kind !== 'expense' && kind !== 'income' && kind !== 'transfer') continue
    // What a category is, only its feature knows. So its own table says where an entry counts, and this one stays
    // the same without it
    const own =
      kind === 'transfer'
        ? { fee: body.fee && { amount: body.fee.amount } }
        : { category: undefined }
    rows.set(id, { ...body, ...own, ...frameOf(one), kind, isApart: standings.apart.has(id) })
  }
  return rows
}

const counts = ({ journal, standings }: Book) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, one] of journal.entries) {
    const { kind, body } = one.now
    if (kind !== 'count') continue
    const unexplained = standings.accounts.get(body.account)?.unexplained.get(id)
    // What it knew can be a long list, and only the sums need it
    rows.set(id, { ...body, knew: undefined, ...frameOf(one), unexplained })
  }
  return rows
}

/** What the last count of each account in sight says. With the account's `moves`, addUp() makes a balance of it */
const balances = ({ standings }: Book) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, { last }] of standings.accounts) {
    rows.set(id, { counted: last.amount, last: last.id })
  }
  return rows
}

/**
 * What each entry does to an account in sight, as addUp() needs it. Without `isIn`, the app asks whether the last
 * count has it. In `knew`, a new count lists the `setter` of each one in the balance from the last three days, by `clock`.
 */
const moves = ({ standings }: Book) => {
  const rows = new Map<string, Row>()
  for (const [account, { parts }] of standings.accounts) {
    for (const { amount, day, isIn, move } of parts) {
      const { id, setter, written } = move
      const row = { account, entry: id, amount, day, isIn, setter, clock: written.clock }
      // A transfer has a side in two accounts
      rows.set(`${account} ${id}`, row)
    }
  }
  return rows
}

/** What is set for the whole book, by its name. The main currency is as rule 9 of decision 0001 has it */
const settings = ({ journal }: Book) => {
  const isFirst = ([, { isThere, now }]: [EntryId, Merged]) => isThere && now.kind === 'currency'
  const main = journal.settings.main ?? [...journal.entries].find(isFirst)?.[0]
  return new Map(main && [['main', { currency: main }]])
}

/** The tables of the core. A new one only has to be added here */
const TABLES = Object.entries({
  accounts,
  balances,
  counts,
  currencies,
  entries,
  moves,
  settings,
} satisfies Record<string, Table['rows']>).map(([name, rows]): Table => ({ name, rows }))

// Half a character, such as one part of an emoji cut in two, has no bytes of its own. In a store, two of them can
// become the same
export const isWhole = (held: unknown): held is string =>
  typeof held === 'string' && held.isWellFormed()

// Besides its items, a list only has its length. What a failed search put at -1 would be lost in a copy without a word
const isList = (held: unknown): held is readonly unknown[] =>
  Array.isArray(held) &&
  Object.getPrototypeOf(held) === Array.prototype &&
  Reflect.ownKeys(held).length === held.length + 1

/**
 * A copy that holds all that went in, and that a store gives back letter for letter. Only a part that is undefined
 * is left out. Anything else is refused and never turned into something that can be stored, because it comes from
 * a mistake, and a row that changes on its way would be saved each time.
 */
const storable = (held: unknown, table: string): Plain => {
  if (held === null || typeof held === 'boolean' || isWhole(held)) return held
  if (typeof held === 'number' && Number.isFinite(held) && !Object.is(held, -0)) return held
  // A gap is undefined here, and so it is refused
  if (isList(held)) return Array.from(held, (one) => storable(one, table))
  if (typeof held === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(held))) {
    // All of them, also symbols and what is hidden
    const names = Reflect.ownKeys(held)
    if (names.every(isWhole)) {
      const parts = names.map((name) => [name, (held as Record<string, unknown>)[name]] as const)
      const filled = parts.filter(([, one]) => one !== undefined)
      return Object.fromEntries(filled.map(([name, one]) => [name, storable(one, table)]))
    }
  }
  // No message says what was in it
  throw new TypeError(`a row of ${table} holds something that cannot be stored as it is`)
}

/**
 * Fills every table from what merge() gave: those of the core, and those that the features bring. The order of
 * arrival has no say. standingsIn() says what `labels` needs.
 *
 * A feature is left out by not bringing its tables. The same merged book then gives the same tables of the core,
 * without exception. That is no promise about an app that does not know the kinds of a feature, and so merges
 * another book: what names such a kind in `must` is missing there and in no sum, as section 4 of decision 0001
 * has it. So readEntry() and merge() get the kinds of every feature, also of one that brings no tables.
 */
export const fillTables = <Features extends Kinds>(
  merged: Journal<Features>,
  labels: ReadonlyMap<EntryId, DeviceId>,
  brought: readonly Table[],
): Map<string, Rows> => {
  const journal = merged as unknown as Journal
  const book = { journal, standings: standingsIn(journal, labels) }
  if (!isList(brought)) throw new TypeError('the list of tables holds something besides its items')
  const filled = new Map<string, Rows>()
  for (const { name, rows } of [...TABLES, ...brought]) {
    if (!isWhole(name)) throw new TypeError('the name of a table cannot be stored as it is')
    if (filled.has(name)) throw new TypeError(`two tables have the name ${name}`)
    const own = new Map<string, Row>()
    const given = rows(book)
    for (const [key, row] of given) {
      if (!isWhole(key)) throw new TypeError(`a key of ${name} cannot be stored as it is`)
      own.set(key, storable(row, name) as Row)
    }
    if (Reflect.ownKeys(given).length > 0)
      throw new TypeError(`${name} holds something besides its rows`)
    filled.set(name, own)
  }
  return filled
}
