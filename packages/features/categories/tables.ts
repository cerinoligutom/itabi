import { tableOf } from '../../core/index.ts'
import type { Book, EntryId, Journal, Row, Table } from '../../core/index.ts'
import { kinds } from './entries.ts'

type Kinds = typeof kinds

/** The place of a category among the others. One that was taken out keeps it */
export type Place = {
  readonly id: EntryId
  /** As it is written, also if this version does not know the word */
  readonly for: unknown
  readonly isThere: boolean
  above: Place | undefined
  /** How many there are right below it, by how many levels each of them takes up. The 1 for none stands for itself */
  readonly below: number[]
}

const LEVELS = 5

/** The category itself and all above it, from the lowest to the top */
const upFrom = (place: Place | undefined): Place[] => {
  const way: Place[] = []
  for (let one = place; one; one = one.above) way.push(one)
  return way
}
/** How many levels it takes up, together with all that is below it */
const heightOf = ({ below }: Place) => below.findLastIndex((count) => count > 0) + 1
/** Notes that one of this height comes or goes right below a place. Only this way is a step quick below thousands */
const note = (place: Place | undefined, height: number, by: 1 | -1) => {
  if (!place) return
  const before = heightOf(place)
  place.below[height]! += by
  const after = heightOf(place)
  if (before === after) return
  note(place.above, before, -1)
  note(place.above, after, 1)
}
const fits = (place: Place, above: Place): boolean => {
  const way = upFrom(above)
  return place.for === above.for && !way.includes(place) && way.length + heightOf(place) <= LEVELS
}

/** Puts the categories into each other one by one, as rule 8 of decision 0001 has it */
export const placesIn = ({ entries, checked }: Journal<Kinds>): Map<EntryId, Place> => {
  const places = new Map<EntryId, Place>()
  const steps = new Map<EntryId, { place: Place; parent: unknown }>()
  for (const [id, { isThere, typed, changes }] of entries) {
    if (typed.kind !== 'categories/category') continue
    // What was read has no word that is not known. Only the text as it came does
    const body = checked.get(id)?.raw?.body as { readonly for: unknown }
    const place = {
      id,
      for: body.for,
      isThere,
      above: undefined,
      below: [1, 0, 0, 0, 0],
    }
    places.set(id, place)
    steps.set(id, { place, parent: typed.body.parent })
    for (const { by, part, value, isThere: holds } of changes) {
      if (part === 'parent' && holds) steps.set(by, { place, parent: value })
    }
  }
  // An entry takes one step at most, and the journal has all of them in their order
  for (const id of entries.keys()) {
    const step = steps.get(id)
    if (!step) continue
    const { place, parent } = step
    // Without a parent, or with one that leads nowhere, it goes to the top
    const above = places.get(parent as EntryId)
    if (above && !fits(place, above)) continue
    const height = heightOf(place)
    note(place.above, height, -1)
    place.above = above
    note(above, height, 1)
  }
  return places
}

/** The nearest one from here on up that is there */
const nearest = (place: Place | undefined) => upFrom(place).find((one) => one.isThere)?.id

/** Every category. Its `parent` is the nearest one above that is there, so it can be shown as it stands */
const tree = ({ journal }: Book<Kinds>) => {
  const places = placesIn(journal)
  const rows = new Map<EntryId, Row>()
  for (const [id, { isThere, now }] of journal.entries) {
    if (now.kind !== 'categories/category') continue
    const parent = nearest(places.get(id)?.above)
    rows.set(id, { ...now.body, parent, isThere, by: now.by, written: now.written })
  }
  return rows
}

/**
 * In which category an entry counts, or the fee of a transfer. One without a row counts in none, and neither does
 * what was taken out or only goes wrong together, because that is in no sum at all
 */
const entries = ({ journal, standings }: Book<Kinds>) => {
  const places = placesIn(journal)
  const rows = new Map<EntryId, Row>()
  for (const [id, { isThere, now }] of journal.entries) {
    if (!isThere || standings.apart.has(id)) continue
    const { kind, body } = now
    if (kind !== 'expense' && kind !== 'income' && kind !== 'transfer') continue
    const named = kind === 'transfer' ? body.fee?.category : body.category
    const place = named && places.get(named)
    if (!place || place.for !== (kind === 'income' ? 'income' : 'spending')) continue
    const category = nearest(place)
    if (category) rows.set(id, { category })
  }
  return rows
}

export const tables: readonly Table[] = [
  tableOf('categories/tree', tree),
  tableOf('categories/entries', entries),
]
