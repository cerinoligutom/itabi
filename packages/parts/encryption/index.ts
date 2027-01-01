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

// Here person is the signing key ID. The user-key and ring locks instead use the sign-up ID.
// The caller supplies the trusted key and its role. Choosing it from records belongs to #25.
type Signer = { person: string; as: 'person' | 'device' }
/** The preview omits the entry even when the core says it is right. Only check can return it. */
export type Copy<F extends Kinds = {}> = {
  readonly person: string
  readonly signature: string
  /** Strict UTF-8. Unreadable bytes can still be locked again. */
  readonly reading: Omit<Reading<F>, 'entry'> & { readonly line?: Line }
  /** Undefined for a mismatched key, signature, readable kind or writer. Roles are checked separately. */
  check(signer: Signer & { public: string }): Reading<F> | undefined
  /** Keep the book, entry ID and writer. The series, number and book key may change. */
  relock(current: Current, label: Label): Locked
}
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
