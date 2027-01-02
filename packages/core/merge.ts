import { ANY_TIME, checkBook, LOGS, order, type Checked } from './book.ts'
import type { Reading } from './entry.ts'
import type { BookId, EntryId } from './id.ts'
import { isRecord } from './json.ts'
import { BOOK, KINDS, type Entry, type Kinds } from './kinds.ts'

type Book = ReadonlyMap<EntryId, Checked>
type Body<Kind extends Entry['kind']> = Extract<Entry, { kind: Kind }>['body']
/** Those of one kind that count, in their order */
type Some<Kind extends Entry['kind']> = { id: EntryId; body: Body<Kind> }[]

/** The list under a key, which begins empty */
export const listed = <Key, One>(lists: Map<Key, One[]>, key: Key): One[] => {
  const found = lists.get(key) ?? []
  if (found.length === 0) lists.set(key, found)
  return found
}

const ofKind = <Kind extends Entry['kind']>(book: Book, kind: Kind): Some<Kind> => {
  const found: Some<Kind> = []
  for (const [id, one] of book) {
    if (one.state === 'counts' && one.entry.kind === kind) {
      found.push({ id, body: one.entry.body as Body<Kind> })
    }
  }
  return found
}

/** What no removal takes out. Of a record or an answer that settles who may write, it only ends a mistake */
const isFixed = (one: Checked | undefined): boolean => {
  if (!one || one.state === 'newer') return !!one
  const { kind, body } = one.raw ?? {}
  const settles = kind === 'answer' && isRecord(body) && ANY_TIME.includes(body.says)
  return one.state !== 'wrong' && (kind === 'device' || settles)
}

export type Removed = {
  /** What is taken out now, also of what does not count. What was put back is not in it */
  readonly out: ReadonlySet<EntryId>
  /** The removals in effect that list an entry, even if it was put back. They hold `fixes` */
  readonly by: ReadonlyMap<EntryId, readonly EntryId[]>
}

/** What the removals take out and what was put back, as rules 3 and 4 of decision 0001 have it */
export const removedIn = (book: Book): Removed => {
  const out = new Set<EntryId>()
  const by = new Map<EntryId, EntryId[]>()
  const removals = new Map(ofKind(book, 'remove').map(({ id, body }) => [id, body]))
  const putbacks = new Map<EntryId, EntryId[]>()
  for (const { id, body } of ofKind(book, 'putback')) listed(putbacks, body.of).push(id)

  const settle = (id: EntryId) => {
    const isBack = putbacks.get(id)?.some((putback) => !out.has(putback))
    if (by.has(id) && !isBack && !isFixed(book.get(id))) out.add(id)
    else out.delete(id)
  }
  const takeOut = (removal: EntryId, saw: readonly EntryId[]) => {
    for (const id of saw) listed(by, id).push(removal)
  }

  // Whatever names an entry is later. So from the last to the first, all that decides about one is settled before it
  for (const [id, one] of [...book].reverse()) {
    if (one.state !== 'counts') continue
    const { kind, body } = one.entry
    if (kind !== 'remove' && kind !== 'putback') continue
    settle(id)
    if (kind === 'remove' && !body.stays && !out.has(id)) takeOut(id, body.saw)
  }
  for (const id of by.keys()) settle(id)

  const isLog = (id: EntryId): boolean => {
    const one = book.get(id)
    return one?.state === 'counts' && LOGS.includes(one.entry.kind)
  }
  const isLeft = (id: EntryId, { saw }: Body<'remove'>): boolean =>
    isLog(id) && !out.has(id) && !saw.includes(id)
  // One that stayed for each double when it was taken out. Each of these has to be a way that the full search goes too:
  // from a log that counts, by removals in effect and over such logs that are all out, to one that was there. From here
  // on, nothing that is out comes back and no removal loses its effect, so a way stays open. What the quick way finds,
  // the full search then finds as well
  const stayed = new Map<EntryId, EntryId>()
  const lastFor = (id: EntryId): EntryId => {
    const passed: EntryId[] = []
    let last = id
    for (let next = stayed.get(id); next && out.has(last); next = stayed.get(last)) {
      passed.push(last)
      last = next
    }
    // Straight to the last one from now on, because a chain can have thousands
    for (const one of passed) stayed.set(one, last)
    return last
  }
  /** One that is there, that stays for the double, and that this removal does not take out itself */
  const findLeft = (body: Body<'remove'>): EntryId | undefined => {
    const last = lastFor(body.stays!)
    if (isLeft(last, body)) return last
    // That was only one of the ways, so look at all. A set takes each name once, and goes on to those that are added
    // on the way
    const ways = new Set([body.stays!])
    for (const id of ways) {
      if (isLeft(id, body)) return id
      if (!isLog(id) || !out.has(id)) continue
      for (const removal of by.get(id)!) {
        const { stays } = removals.get(removal)!
        if (stays) ways.add(stays)
      }
    }
    return undefined
  }
  for (const [id, body] of removals) {
    const left = body.stays && !out.has(id) && findLeft(body)
    if (!left) continue
    // A removal can also name what has not arrived, cannot be right or is held. The full search ends there
    if (isLog(body.of)) stayed.set(body.of, left)
    takeOut(id, body.saw)
    // Besides the double, it lists only what had put the double back. That comes first, because the double goes by it
    for (const one of body.saw) if (one !== body.of) settle(one)
    settle(body.of)
  }
  return { out, by }
}

/** The entries of features that were switched off, as section 3 of decision 0001 has it */
export const stoppedIn = (book: Book, out: ReadonlySet<EntryId>): Set<EntryId> => {
  const ends = new Map<string, EntryId | undefined>()
  // All up to the first “true” after the last “false” are stopped, and without that “true”, all there are
  for (const { id, body } of ofKind(book, 'switch')) {
    if (out.has(id)) continue
    for (const feature of body.features) {
      if (!body.on) ends.set(feature, undefined)
      else if (ends.has(feature) && !ends.get(feature)) ends.set(feature, id)
    }
  }
  const stopped = new Set<EntryId>()
  for (const [id, { raw, written }] of ends.size ? book : []) {
    const [feature, inside] = typeof raw?.kind === 'string' ? raw.kind.split('/') : []
    if (feature === undefined || inside === undefined || !written || !ends.has(feature)) continue
    const end = ends.get(feature)
    if (!end || order(written, id, book.get(end)!.written!, end) < 0) stopped.add(id)
  }
  return stopped
}

/** One part that one correction sets */
export type Change = {
  /** The correction */
  readonly by: EntryId
  readonly part: string
  /** Null empties the part. Undefined is a word that this version does not know */
  readonly value: unknown
  /** What had set the part, as the writer saw it */
  readonly was: EntryId | undefined
  /** Whether the correction is there. One that was taken out stays in the history, and sets nothing */
  readonly isThere: boolean
}
export type Changes = {
  /** By the entry that they correct, each list in the order. The last one that is there holds */
  readonly entries: ReadonlyMap<EntryId, readonly Change[]>
  readonly book: readonly Change[]
}

export const changesIn = (book: Book, out: ReadonlySet<EntryId>, bookId: BookId): Changes => {
  const entries = new Map<EntryId, Change[]>()
  const ofBook: Change[] = []
  for (const { id: by, body } of ofKind(book, 'correct')) {
    // The ID of the book means the book, even if an entry has the same one
    const changes = body.of === bookId ? ofBook : listed(entries, body.of as EntryId)
    for (const [part, value] of Object.entries(body.set)) {
      const was = Object.hasOwn(body.was, part) ? body.was[part] : undefined
      changes.push({ by, part, value, was, isThere: !out.has(by) })
    }
  }
  return { entries, book: ofBook }
}

/**
 * What a body holds after its corrections, each part by itself. A part that is empty, unknown or names nothing is
 * undefined or left out. The body that was typed stays as it is.
 */
export const correctedBy = <Held extends object>(
  typed: Held,
  changes: readonly Change[],
  correctable: readonly string[],
): Held => {
  const body = { ...typed } as Record<string, unknown>
  for (const { part, value, isThere } of changes) {
    if (isThere && correctable.includes(part)) body[part] = value ?? undefined
  }
  return body as Held
}

/** An entry that counts, whether it is there or was taken out */
export type Merged<Features extends Kinds = {}> = {
  readonly isThere: boolean
  /** As it was typed */
  readonly typed: Entry<Features>
  /** With what its corrections set */
  readonly now: Entry<Features>
  /** Every correction of it, by part and in the order, also those that were taken out */
  readonly changes: readonly Change[]
}
export type Journal<Features extends Kinds = {}> = {
  /** All that count, in their order */
  readonly entries: ReadonlyMap<EntryId, Merged<Features>>
  /** What was set for the whole book */
  readonly settings: { readonly main?: EntryId | undefined; readonly changes: readonly Change[] }
  /** Every entry that plays a part, also those that do not count */
  readonly checked: ReadonlyMap<EntryId, Checked<Features>>
  readonly removed: Removed
}

/**
 * The entry that set what a part holds now, for the `was` of a correction. Also for a part or a word that this
 * version does not know, which `now` leaves out. Undefined if nothing had set it, or if the entry does not count.
 */
export const setterOf = (
  {
    entries,
    checked,
  }: {
    readonly entries: ReadonlyMap<EntryId, Pick<Merged, 'changes'>>
    readonly checked: ReadonlyMap<EntryId, Pick<Checked, 'raw'>>
  },
  id: EntryId,
  part: string,
): EntryId | undefined => {
  const entry = entries.get(id)
  const last = entry?.changes.findLast((one) => one.isThere && one.part === part)
  if (!entry || last) return last?.by
  // Only the text as it came still has the parts that are not known
  const body = checked.get(id)?.raw?.body
  return isRecord(body) && Object.hasOwn(body, part) ? id : undefined
}

/**
 * Works out what is there and what holds now, from what readEntry() gave for everything that arrived. The order
 * of arrival has no say. `held` names the entries that wait or were refused. They are treated as absent.
 */
export const merge = <Features extends Kinds>(
  readings: ReadonlyMap<EntryId, Reading<Features>>,
  book: BookId,
  features: Features,
  held: ReadonlySet<EntryId> = new Set(),
): Journal<Features> => {
  const kinds: Kinds = { ...features, ...KINDS }
  const present = held.size ? new Map([...readings].filter(([id]) => !held.has(id))) : readings
  const first = checkBook(present, book, features) as Map<EntryId, Checked>
  // No feature has a say in what a removal or a switch does, so what these two find holds after the second check as well
  const removed = removedIn(first)
  const stopped = stoppedIn(first, removed.out)
  const checked = stopped.size
    ? (checkBook(present, book, features, stopped) as Map<EntryId, Checked>)
    : first

  const changes = changesIn(checked, removed.out, book)
  const entries = new Map<EntryId, Merged>()
  for (const [id, one] of checked) {
    if (one.state !== 'counts') continue
    const typed = one.entry
    const own = changes.entries.get(id) ?? []
    const body = own.length && correctedBy(typed.body, own, kinds[typed.kind]!.correctable)
    const now = body ? ({ ...typed, body } as Entry) : typed
    entries.set(id, { isThere: !removed.out.has(id), typed, now, changes: own })
  }
  const { main } = correctedBy<{ main?: EntryId }>({}, changes.book, BOOK.correctable)
  const settings = { main, changes: changes.book }
  const journal: Journal = { entries, settings, checked, removed }
  return journal as unknown as Journal<Features>
}
