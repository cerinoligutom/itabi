// What comes in over the network, and how the bytes of an entry travel in JSON
import { LARGEST, PAGE, Refused, type Placed } from '../list/index.ts'

/**
 * 17,528,624 bytes: 50 entries of 256 KiB each, which base64 makes a third longer, and 1 KiB for the rest of each and for the list around them.
 * So whatever the list would take fits into one request, and nobody has to split it by size. That goes for compact JSON, as JSON.stringify
 * writes it. With spaces in between, or with \/ for each / of the base64, the largest ones do not fit
 */
export const LIMIT = PAGE * (Math.ceil(LARGEST / 3) * 4 + 1024) + 1024

/**
 * Reads to the end, and throws Refused as soon as it is too much. What the header says about the size does not count.
 * It is copied into one piece, so a body that comes byte by byte takes no more room than any other
 */
export const receive = async (body: Request['body']): Promise<string> => {
  let held = new Uint8Array(64 * 1024)
  let size = 0
  // Whoever runs this still needs the connection for the answer, and some close it with the body
  for await (const part of body?.values({ preventCancel: true }) ?? []) {
    const end = size + part.length
    if (end > LIMIT) throw new Refused('large')
    if (end > held.length) {
      const more = new Uint8Array(Math.min(LIMIT, Math.max(end, held.length * 2)))
      more.set(held)
      held = more
    }
    held.set(part, size)
    size = end
  }
  return Buffer.from(held.buffer, 0, size).toString()
}

/** Undefined unless it is base64 to the letter. Node alone passes over what does not belong there */
const toBytes = (text: unknown) => {
  if (typeof text !== 'string') return undefined
  const held = Buffer.from(text, 'base64')
  return held.toString('base64') === text ? held : undefined
}
const toText = (held: Uint8Array) => Buffer.from(held).toString('base64')

/**
 * An entry has 31 of these signs with the comma behind it, so 50 have 1,550. A body of nothing but brackets takes 70 times its own size
 * once it is read, more than a gigabyte, and one such request could stop a small server
 */
const MOST = PAGE * 40
const isCrowded = (text: string) => {
  let signs = 0
  for (const _ of text.matchAll(/[[{:,]/g)) if (++signs > MOST) return true
  return false
}

/** A plain list for the list of the book, which checks everything else. Empty if it is none, and that is refused there */
export const fromJson = (text: string): unknown[] => {
  if (isCrowded(text)) return []
  let sent: unknown
  try {
    sent = JSON.parse(text)
  } catch {
    // That error quotes what was sent
  }
  if (!Array.isArray(sent)) return []
  // One too many is enough to be refused
  return sent.slice(0, PAGE + 1).map((entry: Record<string, unknown> | null) => {
    if (typeof entry !== 'object' || entry === null) return entry
    entry.nonce = toBytes(entry.nonce)
    entry.locked = toBytes(entry.locked)
    return entry
  })
}

export const toJson = ({ nonce, locked, ...rest }: Placed) => ({
  ...rest,
  nonce: toText(nonce),
  locked: toText(locked),
})
