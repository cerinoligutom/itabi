// What the server asks of an entry. It looks at the label, the note and the size, and never at what is locked
import { z } from 'zod'

/** Four times what decision 0001 allows, almost, so that a newer app can have a higher limit */
export const LARGEST = 256 * 1024
/** The most entries in a page, and in what is sent at once */
export const PAGE = 50

const hex = (length: number) => z.string().regex(new RegExp(`^[a-f0-9]{${length}}$`))
const id = hex(32)
const place = z
  .int()
  .min(0)
  .refine((number) => !Object.is(number, -0))
/** A copy, and every check after it looks at the copy. Whoever sent the bytes may use theirs again, or change their size */
const bytes = z
  .custom<Uint8Array>((held) => held instanceof Uint8Array)
  .transform((held): Uint8Array => new Uint8Array(held))

const note = z.strictObject({
  sender: id,
  place,
  print: hex(64),
  signature: hex(128),
})
const entry = z.strictObject({
  label: z.strictObject({
    book: id,
    id,
    device: id,
    series: id,
    number: z.int().min(1),
    key: id,
  }),
  form: z.literal(1),
  nonce: bytes.refine((held) => held.length === 24),
  locked: bytes.refine((held) => held.length > 0),
  /** What its sender had seen. An assistant sends the entry of another device without one */
  note: note.nullable(),
})
export type Note = z.infer<typeof note>
export type Sent = z.infer<typeof entry>

/**
 * `batch`: none, or more than 50. `label`: one is not in order, or belongs to another book. `large`: one is over the limit.
 * `differs`: an ID or a number does not fit the list, so the sender has to compare the two. `place`: no book or place to read from
 */
export type Reason = 'batch' | 'label' | 'large' | 'differs' | 'place'
export class Refused extends Error {
  readonly reason: Reason
  constructor(reason: Reason) {
    super(reason)
    this.reason = reason
  }
}

/** Undefined if anything goes wrong on the way, such as in a getter. That error can hold anything, so it stays in here */
const take = <T>(read: () => T) => {
  try {
    return read()
  } catch {
    return undefined
  }
}

/** What is written later is what comes out of here, and nothing that the caller still holds */
export const check = (book: string, batch: readonly unknown[]): Sent[] => {
  // Once, because it could be another one the next time
  const length = take(() => (Array.isArray(batch) ? batch.length : 0)) ?? 0
  if (!(length >= 1 && length <= PAGE)) throw new Refused('batch')
  // By number, because “map” passes over a hole
  return Array.from({ length }, (_, at) => {
    const data = take(() => entry.safeParse(batch[at]).data)
    if (data?.label.book !== book) throw new Refused('label')
    if (data.locked.length > LARGEST) throw new Refused('large')
    return data
  })
}

export const checkPlace = (book: unknown, from: unknown) => {
  if (!id.safeParse(book).success || !place.safeParse(from).success) throw new Refused('place')
}
