import type { Entry, Kinds, Line, Reading } from '../../core/index.ts'

export type Settings = { memoryMiB: number; passes: number }
export type Password = Settings & { salt: string }
// Only signIn and the salt and costs go to the server. The lock stays on this device.
export type Keys = { way: 'password' | 'recovery'; signIn: string; lock: string }

type Named = { id: string }
type Signing = Named & { public: string; seed?: string }
export type Ring = {
  form: 1
  number: number
  person: Named & { keys: Signing[] }
  books: (Named & { keys: (Named & { key: string })[] })[]
}
/** Supplied from the trusted ring, independently of the incoming label. */
export type Current = Named & { book: string; key: string }
export type Label = Named & {
  book: string
  device: string
  series: string
  number: number
  key: string
}
export type Seen = { sender: string; place: number; print: string }
export type Locked = { form: 1; nonce: Uint8Array; locked: Uint8Array }

// #25 supplies the trusted signer. Here person is the ID of the signing key.
type Signer = { person: string; as: 'person' | 'device' }
type Preview = Omit<Reading, 'entry' | 'text'> & { readonly line?: Line; readonly text?: string }
type Check<F extends Kinds> =
  | (Reading<F> & { readonly signatureFits: true; readonly writerFits: true })
  | (Preview & { readonly signatureFits: false; readonly writerFits: boolean | undefined })
  | (Preview & { readonly signatureFits: true; readonly writerFits: false | undefined })
export type Copy<F extends Kinds = {}> = {
  readonly person: string
  readonly signature: string
  /** No entry here. Invalid UTF-8 gives wrong without text. A failing feature reader can throw. */
  readonly reading: Preview
  /** Missing or invalid by leaves writerFits undefined. A malformed signer or failing reader can throw. */
  check(signer: Signer & { public: string }): Check<F>
  /** Throws for a changed book, entry ID or writer, a mismatched key ID or a failed lock. */
  relock(current: Current, label: Label): Locked
}
/** Invalid inputs and library failures throw only "encryption failed". */
export interface Encryption {
  newKey(): string
  publicKey(seed: string): string
  /** For each last argument, pass the prior settings or ring for this person, or undefined on first use. */
  newPassword(password: string, last: Settings | undefined): { settings: Password; keys: Keys }
  password(password: string, settings: Password, last: Settings | undefined): Keys
  newRecovery(): string
  recovery(paper: string): Keys
  lockUser(person: string, keys: Keys, user: string): Uint8Array
  openUser(person: string, keys: Keys, locked: Uint8Array): string
  lockRing(user: string, ring: Ring, last: Ring | undefined): Uint8Array
  openRing(
    user: string,
    person: string,
    number: number,
    locked: Uint8Array,
    last: Ring | undefined,
  ): Ring
  lock<F extends Kinds>(
    current: Current,
    label: Label,
    signer: Signer & { seed: string },
    entry: Entry<F>,
    features: F,
  ): Locked
  open<F extends Kinds>(current: Current, label: Label, box: Locked, features: F): Copy<F>
  fingerprint(before: string, label: Label): string
  signNote(label: Label, seen: Seen, seed: string): string
  checkNote(label: Label, seen: Seen, signature: string, publicKey: string): void
}

export { forTests, forWeb } from './sodium.ts'
