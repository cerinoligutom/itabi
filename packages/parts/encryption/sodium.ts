import s from 'libsodium-wrappers-sumo'

import { readEntry, writeEntry, type Random } from '../../core/index.ts'
import { canonical } from '../../core/json.ts'
import type { Current, Encryption, Keys, Label, Password, Ring, Seen, Settings } from './index.ts'

function requireValid(ok: boolean) {
  if (!ok) throw Error('encryption failed')
}

// No details from the library, a parser or the caller cross this boundary.
function attempt<T>(run: () => T): T {
  try {
    return run()
  } catch {
    throw Error('encryption failed')
  }
}

function hex(value: string, length = 64) {
  requireValid(typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value))
  return value
}
const id = (v: string) => hex(v, 32)
const key = (v: string) => s.from_hex(hex(v))
const pair = (seed: string) => s.crypto_sign_seed_keypair(key(seed))
const decode = (b: Uint8Array) =>
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b)
function join(...parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let at = 0
  for (const part of parts) {
    bytes.set(part, at)
    at += part.length
  }
  return bytes
}
const hash = (input: string | Uint8Array) => s.crypto_generichash(32, input, null)

function number(n: number, min = 1) {
  requireValid(Number.isSafeInteger(n) && n >= min && !Object.is(n, -0))
  return n
}
const fields = (l: Label) =>
  [id(l.book), id(l.id), id(l.device), id(l.series), number(l.number)].join(' ')
const label = (l: Label) => `${fields(l)} ${id(l.key)}`
const note = (l: Label, n: Seen) =>
  `itabi seen 1 ${label(l)} ${id(n.sender)} ${number(n.place, 0)} ${hex(n.print)}`
const signed = (l: Label, person: string, as: 'person' | 'device', text: Uint8Array) => {
  requireValid(as === 'person' || as === 'device')
  const domain = as === 'person' ? 'device' : 'entry'
  return join(s.from_string(`itabi ${domain} 1 ${id(l.book)} ${id(l.id)} ${id(person)}\n`), text)
}
const userLine = (person: string, way: Keys['way']) => {
  requireValid(way === 'password' || way === 'recovery')
  return `itabi user-key 1 ${id(person)} ${way}`
}
const ringLine = (person: string, n: number) => `itabi ring 1 ${id(person)} ${number(n)}`

// The only place for null is inside an entry's correction. A ring has none.
function checkParts(value: unknown) {
  requireValid(value !== null)
  if (value && typeof value === 'object') Object.values(value).forEach(checkParts)
}

function ringText(r: Ring, last?: Ring) {
  checkParts(r)
  requireValid(r.form === 1 && Array.isArray(r.books))
  const ids = new Set<string>()
  const unique = (name: string) => {
    requireValid(!ids.has(id(name)))
    ids.add(name)
  }
  const keys = r.person.keys
  requireValid(Array.isArray(keys) && keys.length > 0)
  keys.forEach((k, i) => {
    unique(k.id)
    hex(k.public)
    requireValid(
      i === keys.length - 1
        ? !!k.seed && s.to_hex(pair(k.seed).publicKey) === k.public
        : k.seed === undefined,
    )
  })
  const books = new Map<string, Ring['books'][number]>()
  r.books.forEach((b, i) => {
    requireValid(
      id(b.id) > (r.books[i - 1]?.id ?? '') && Array.isArray(b.keys) && b.keys.length > 0,
    )
    books.set(b.id, b)
    for (const k of b.keys) {
      unique(k.id)
      hex(k.key)
    }
  })
  const text = canonical(r)
  if (last) {
    requireValid(r.person.id === last.person.id && r.number >= last.number)
    if (r.number === last.number) requireValid(text === canonical(last))
    last.person.keys.forEach((k, i) =>
      requireValid(keys[i]?.id === k.id && keys[i]?.public === k.public),
    )
    for (const b of last.books)
      b.keys.forEach((k, i) => {
        const next = books.get(b.id)?.keys[i]
        requireValid(next?.id === k.id && next?.key === k.key)
      })
  }
  return text
}

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
function convert(values: number[], width: number, size: number) {
  const bits = values.map((n) => n.toString(2).padStart(width, '0')).join('')
  return Array.from({ length: 120 / size }, (_, i) =>
    parseInt(bits.slice(i * size, (i + 1) * size), 2),
  )
}

function two(base: Uint8Array, way: Keys['way']): Keys {
  const context = way === 'password' ? 'itabipwd' : 'itabirec'
  const derive = (n: number) => s.crypto_kdf_derive_from_key(32, n, context, base, 'hex')
  return { way, signIn: derive(1), lock: derive(2) }
}
function bounds({ memoryMiB, passes }: Settings) {
  requireValid(number(memoryMiB, 64) <= 1024 && number(passes, 3) <= 10)
}
function password(text: string, settings: Password, last?: Settings) {
  const { memoryMiB, passes, salt } = settings
  bounds({ memoryMiB, passes })
  if (last) {
    bounds(last)
    requireValid(memoryMiB >= last.memoryMiB && passes >= last.passes)
  }
  requireValid(text.isWellFormed())
  const normalized = text.replace(/\p{Zs}/gu, ' ').normalize('NFC')
  const base = s.crypto_pwhash(
    32,
    normalized,
    s.from_hex(id(salt)),
    passes,
    memoryMiB * 1048576,
    s.crypto_pwhash_ALG_ARGON2ID13,
  )
  return two(base, 'password')
}

function decrypt(data: Uint8Array, line: string, k: string, nonce: Uint8Array, padded = true) {
  requireValid(data instanceof Uint8Array && nonce instanceof Uint8Array && nonce.length === 24)
  const plain = s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, data, line, nonce, key(k))
  // The writer pads to 512 today, but the reader only needs the final marker.
  return padded ? s.unpad(plain, plain.length) : plain
}

function lockLine(current: Current, l: Label) {
  requireValid(l.book === current.book && l.key === current.id)
  return `itabi lock 1 ${label(l)}`
}

async function encryption(random: Random): Promise<Encryption> {
  try {
    await s.ready
  } catch {
    throw Error('encryption failed')
  }
  const fresh = (length: number) => {
    const b = random(length)
    requireValid(b instanceof Uint8Array && b.length === length)
    return b
  }
  function seal(data: Uint8Array, line: string, k: string) {
    const nonce = fresh(24)
    const locked = s.crypto_aead_xchacha20poly1305_ietf_encrypt(data, line, null, nonce, key(k))
    return { form: 1 as const, nonce, locked }
  }
  const wrap = (b: ReturnType<typeof seal>) => join(b.nonce, b.locked)
  const sealCopy = (current: Current, l: Label, data: Uint8Array) =>
    seal(s.pad(data, 512), lockLine(current, l), current.key)
  return {
    newKey: () => attempt(() => s.to_hex(fresh(32))),
    publicKey: (seed) => attempt(() => s.to_hex(pair(seed).publicKey)),
    newPassword: (text, last) =>
      attempt(() => {
        const settings = {
          salt: s.to_hex(fresh(16)),
          memoryMiB: Math.max(256, last?.memoryMiB ?? 0),
          passes: last?.passes ?? 3,
        }
        return { settings, keys: password(text, settings, last) }
      }),
    password: (text, settings, last) => attempt(() => password(text, settings, last)),
    newRecovery: () =>
      attempt(() => {
        const chars = convert([...fresh(15)], 8, 5)
          .map((n) => alphabet[n])
          .join('')
        return chars.match(/.{4}/g)!.join(' ')
      }),
    recovery: (paper) =>
      attempt(() => {
        requireValid(/^[a-zA-Z0-9 -]+$/.test(paper))
        const chars = paper
          .toUpperCase()
          .replace(/[ -]/g, '')
          .replaceAll('O', '0')
          .replace(/[IL]/g, '1')
        const digits = Array.from(chars, (c) => alphabet.indexOf(c))
        requireValid(digits.length === 24 && !digits.includes(-1))
        return two(hash(new Uint8Array(convert(digits, 5, 8))), 'recovery')
      }),
    lockUser: (person, keys, user) =>
      attempt(() => wrap(seal(key(user), userLine(person, keys.way), keys.lock))),
    openUser: (person, keys, b) =>
      attempt(() => {
        requireValid(b.length === 72)
        return s.to_hex(
          decrypt(b.slice(24), userLine(person, keys.way), keys.lock, b.slice(0, 24), false),
        )
      }),
    lockRing: (user, r, last) =>
      attempt(() => {
        const data = s.pad(s.from_string(ringText(r, last)), 512)
        return wrap(seal(data, ringLine(r.person.id, r.number), user))
      }),
    openRing: (user, person, n, b, last) =>
      attempt(() => {
        const text = decode(decrypt(b.slice(24), ringLine(person, n), user, b.slice(0, 24)))
        const r: Ring = JSON.parse(text)
        requireValid(r.number === n && r.person.id === person && ringText(r, last) === text)
        return r
      }),
    lock: (current, l, signer, entry, features) =>
      attempt(() => {
        requireValid(entry.by === l.device)
        requireValid((entry.kind === 'device') === (signer.as === 'person'))
        const text = s.from_string(writeEntry(entry, features))
        const sig = s.crypto_sign_detached(
          signed(l, signer.person, signer.as, text),
          pair(signer.seed).privateKey,
        )
        return sealCopy(current, l, join(sig, s.from_hex(signer.person), text))
      }),
    open: (current, label, b, features) =>
      attempt(() => {
        const l = { ...label }
        requireValid(b.form === 1)
        const data = decrypt(b.locked, lockLine(current, l), current.key, b.nonce)
        requireValid(data.length >= 80)
        const sig = data.subarray(0, 64)
        const person = s.to_hex(data.subarray(64, 80))
        const text = data.subarray(80)
        const read = () => {
          let value
          try {
            value = decode(text)
          } catch {
            return { state: 'wrong', line: 'text' } as const
          }
          return readEntry(value, features)
        }
        const preview = (r: ReturnType<typeof read> & { entry?: unknown }) => {
          const { entry: _entry, ...rest } = r
          return rest
        }
        return {
          person,
          signature: s.to_hex(sig),
          get reading() {
            return attempt(() => preview(read()))
          },
          check: (signer) =>
            attempt(() => {
              const message = signed(l, person, signer.as, text)
              const fits = s.crypto_sign_verify_detached(sig, message, key(signer.public))
              const valid = person === signer.person && fits
              const r = read()
              if (!('text' in r)) return { ...r, signatureFits: valid, writerFits: undefined }
              const by = r.raw?.by
              const writerFits =
                typeof by === 'string' && /^[a-f0-9]{32}$/.test(by) ? by === l.device : undefined
              const device = r.raw?.kind === 'device'
              const signatureFits = valid && (!r.raw || device === (signer.as === 'person'))
              if (!signatureFits) return { ...preview(r), signatureFits, writerFits }
              if (!writerFits) return { ...preview(r), signatureFits, writerFits }
              return { ...r, signatureFits, writerFits }
            }),
          relock: (next, other) =>
            attempt(() => {
              requireValid(other.book === l.book && other.id === l.id && other.device === l.device)
              return sealCopy(next, other, data)
            }),
        }
      }),
    fingerprint: (before, l) =>
      attempt(() => s.to_hex(hash(`itabi list 1 ${hex(before)} ${fields(l)}`))),
    signNote: (l, n, seed) =>
      attempt(() => s.crypto_sign_detached(note(l, n), pair(seed).privateKey, 'hex')),
    checkNote: (l, n, sig, pub) =>
      attempt(() => {
        requireValid(s.crypto_sign_verify_detached(s.from_hex(hex(sig, 128)), note(l, n), key(pub)))
      }),
  }
}

/** Tests supply bytes in order, including the four fixed nonces of decision 0001. */
export const forTests = (random: Random): Promise<Encryption> => encryption(random)
export const forWeb = (): Promise<Encryption> => encryption((n) => s.randombytes_buf(n))
