// What the server asks of an entry. It looks at the label, the note and the size, and never at what is locked
import { z } from 'zod'

/** Four times what decision 0001 allows, almost, so that a newer app can have a higher limit */
export const LARGEST = 256 * 1024
/** The most entries in a page, and in what is sent at once */
export const PAGE = 50

const hex = (length: number) => z.string().regex(new RegExp(`^[a-f0-9]{${length}}$`))
const id = hex(32)
const bytes = z.custom<Uint8Array>((held) => held instanceof Uint8Array)

const note = z.strictObject({
  sender: id,
  place: z.int().min(0),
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

export const check = (book: string, batch: readonly unknown[]): Sent[] => {
  if (batch.length < 1 || batch.length > PAGE) throw new Refused('batch')
  return batch.map((one) => {
    const { data } = entry.safeParse(one)
    if (data?.label.book !== book) throw new Refused('label')
    if (data.locked.length > LARGEST) throw new Refused('large')
    return data
  })
}

export const checkPlace = (book: unknown, place: unknown) => {
  if (!id.safeParse(book).success || !z.int().min(0).safeParse(place).success)
    throw new Refused('place')
}
