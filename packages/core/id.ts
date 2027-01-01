declare const of: unique symbol

type Id<Kind> = string & { readonly [of]: Kind }
export type BookId = Id<'book'>
export type DeviceId = Id<'device'>
export type EntryId = Id<'entry'>

/** Gives random bytes. The apps hand in the secure source of their system, and a test decides them */
export type Random = (length: number) => Uint8Array

// 128 random bits as 32 lowercase hex characters, so that a device can make one without asking anyone
const id = <Kind>(random: Random): Id<Kind> => {
  const bytes = Array.from(random(16))
  const isByte = (byte: number) => Number.isInteger(byte) && byte >= 0 && byte <= 255
  if (bytes.length !== 16 || !bytes.every(isByte)) {
    throw new RangeError('an ID takes 16 random bytes')
  }
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('') as Id<Kind>
}

export const bookId = (random: Random): BookId => id(random)
export const deviceId = (random: Random): DeviceId => id(random)
export const entryId = (random: Random): EntryId => id(random)
