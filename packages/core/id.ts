declare const of: unique symbol

type Id<Kind> = string & { readonly [of]: Kind }
export type BookId = Id<'book'>
export type DeviceId = Id<'device'>
export type EntryId = Id<'entry'>

/** Gives random bytes. The apps hand in the secure source of their system, and a test decides them */
export type Random = (length: number) => Uint8Array

// 128 random bits as 32 lowercase hex characters, so that a device can make one without asking anyone
const id = <Kind>(random: Random): Id<Kind> => {
  const source = random(16)
  // Copy the bytes in memory order, even if the source changes how it iterates.
  const bytes = source instanceof Uint8Array ? new Uint8Array(source) : null
  if (bytes?.length !== 16) throw new RangeError('an ID takes 16 random bytes')
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('') as Id<Kind>
}

export const bookId = (random: Random): BookId => id(random)
export const deviceId = (random: Random): DeviceId => id(random)
export const entryId = (random: Random): EntryId => id(random)
