import s from 'libsodium-wrappers-sumo'
import { describe, expect, it, vi } from 'vitest'

import { readEntry } from '../../core/index.ts'
import { forTests, forWeb, type Label, type Locked, type Ring } from './index.ts'
import v from './vectors/section-8.json'

const { user, device, series, phoneSeed, phonePublic, sixth, settings } = v
const ring = v.ring as Ring
const person = ring.person.id
const signing = ring.person.keys[0]!
const book = ring.books[0]!
const current = { book: book.id, ...book.keys[0]! }
const labelFor = ({ id, number }: { id: string; number: number }): Label => ({
  book: book.id,
  device,
  series,
  id,
  number,
  key: current.id,
})
const snack = v.entries[5]!
const label = labelFor(snack)
const signer = { person: signing.id, as: 'device', seed: phoneSeed, public: phonePublic } as const
let draw = 0
const test = await forTests((n) => new Uint8Array(n).fill(++draw))
const web = await forWeb()
const bytes = (hex: string) => s.from_hex(hex)
const box: Locked = { form: 1, nonce: bytes(sixth.nonce), locked: bytes(sixth.locked) }
const read = (text: string) => {
  const reading = readEntry(text, {})
  if (reading.state !== 'right') throw Error('fixture')
  return reading.entry
}
const flip = (b: Uint8Array) => {
  const copy = b.slice()
  copy[0] = copy[0]! ^ 1
  return copy
}

it('reproduces the random inputs and every byte of all four section 8 locks', async () => {
  const inputs = [v.recovery, v.fromPassword.nonce, v.fromRecovery.nonce, v.ringNonce, sixth.nonce]
  const fixed = await forTests(() => bytes(inputs.shift()!))
  expect(fixed.newRecovery()).toBe(v.paper)
  for (const [way, keys] of [
    ['password', v.fromPassword],
    ['recovery', v.fromRecovery],
  ] as const) {
    expect(s.to_hex(fixed.lockUser(person, { ...keys, way }, user))).toBe(keys.wrapped)
  }
  expect(s.to_hex(fixed.lockRing(user, ring, undefined))).toBe(v.lockedRing)
  expect(fixed.lock(current, label, signer, read(snack.text), {})).toEqual(box)
  const digest = (b: Uint8Array) => s.crypto_generichash(32, b, null, 'hex')
  expect(digest(box.locked)).toBe(sixth.hash)
  expect(digest(bytes(v.lockedRing))).toBe(v.ringHash)
  expect(digest(bytes(v.recovery))).toBe(v.fromRecovery.base)
  expect(
    s.crypto_pwhash(
      32,
      v.password,
      bytes(settings.salt),
      3,
      64 * 1048576,
      s.crypto_pwhash_ALG_ARGON2ID13,
      'hex',
    ),
  ).toBe(v.fromPassword.base)
})

describe.each([
  ['web', web],
  ['tests', test],
] as const)('%s', (_, lock) => {
  const open = (b = box, l = label, key = current) => lock.open(key, l, signer, b, {})
  it('makes fresh keys and derives each public key from its seed', () => {
    expect(lock.newKey()).toMatch(/^[a-f0-9]{64}$/)
    expect(lock.newKey()).not.toBe(lock.newKey())
    expect(lock.publicKey(phoneSeed)).toBe(phonePublic)
    expect(lock.publicKey(signing.seed!)).toBe(signing.public)
  })
  it('checks all ten list links and notes, and signs with the person only for device records', () => {
    let before = '0'.repeat(64)
    for (const sample of v.entries) {
      const l = labelFor(sample)
      before = lock.fingerprint(before, l)
      expect(before).toBe(sample.print)
      const seen = { sender: device, place: sample.place, print: sample.seen }
      expect(lock.signNote(l, seen, phoneSeed)).toBe(sample.note)
      lock.checkNote(l, seen, sample.note, phonePublic)
      const who =
        sample.number === 1
          ? {
              as: 'person' as const,
              person: signing.id,
              seed: signing.seed!,
              public: signing.public,
            }
          : signer
      // The fifth kind belongs to the categories feature. Read it as an older app would.
      const b =
        sample.number === 5
          ? repack(sample.text, sample.signature, 'entry', l)
          : lock.lock(current, l, who, read(sample.text), {})
      const { reading, signature } = lock.open(current, l, who, b, {})
      expect(signature).toBe(sample.signature)
      expect(reading.text).toBe(sample.text)
      expect(reading.state).toBe(sample.number === 5 ? 'unknown' : 'right')
      expect(b.locked.length).toBe([7, 8].includes(l.number) ? 1040 : 528)
      expect(() =>
        lock.open(current, l, { ...who, as: who.as === 'person' ? 'device' : 'person' }, b, {}),
      ).toThrow()
    }
  })
  it('binds the note to its sender, place, print, key and label, but omits the key from the list', () => {
    const seen = { sender: device, place: 5, print: snack.seen }
    for (const change of [{ sender: person }, { place: 6 }, { print: snack.print }]) {
      expect(() => lock.checkNote(label, { ...seen, ...change }, snack.note, phonePublic)).toThrow()
    }
    for (const change of [{ key: person }, { id: person }]) {
      expect(() => lock.checkNote({ ...label, ...change }, seen, snack.note, phonePublic)).toThrow()
    }
    expect(() => lock.checkNote(label, seen, '', phonePublic)).toThrow()
    expect(() => lock.checkNote(label, seen, snack.note, signing.public)).toThrow()
    expect(lock.fingerprint(snack.seen, { ...label, key: person })).toBe(snack.print)
  })
  it('opens the recorded bytes, draws fresh nonces and refuses substitutions', () => {
    expect(open().reading.text).toBe(snack.text)
    const again = () => lock.lock(current, label, signer, read(snack.text), {})
    expect(again().nonce).not.toEqual(again().nonce)
    for (const change of [
      { id: person },
      { device: person },
      { series: person },
      { number: 7 },
      { book: person },
      { key: person },
    ]) {
      expect(() => open(box, { ...label, ...change })).toThrow()
    }
    expect(() => open(box, label, { ...current, book: person })).toThrow()
    expect(() => open(box, label, { ...current, id: person })).toThrow()
    expect(() => open(box, label, { ...current, key: user })).toThrow()
    expect(() => open({ ...box, form: 2 as 1 })).toThrow()
    expect(() => open({ ...box, nonce: flip(box.nonce) })).toThrow()
    expect(() => open({ ...box, locked: flip(box.locked) })).toThrow()
    for (const change of [{ person }, { public: signing.public }]) {
      expect(() => lock.open(current, label, { ...signer, ...change }, box, {})).toThrow()
    }
    expect(() => lock.lock(current, label, signer, read(v.entries[0]!.text), {})).toThrow()
    expect(() =>
      lock.lock(current, { ...label, device: person }, signer, read(snack.text), {}),
    ).toThrow()
  })
  it('checks the original bytes and domain even when the outer lock is valid', () => {
    for (const b of [
      repack(snack.text, '00'.repeat(64)),
      repack(snack.text, ''),
      repack(snack.text + ' ', snack.signature),
      repack(snack.text, undefined, 'device'),
      repack(snack.text.replace(device, person)),
      repack(Uint8Array.of(255)),
      repack('x'.repeat(65537)),
      pack(new Uint8Array(512)),
      pack(s.pad(new Uint8Array(79), 512)),
    ]) {
      expect(() => open(b)).toThrow()
    }
    for (const text of ['\ufeff' + snack.text, snack.text + ' ', 'x'.repeat(65536)]) {
      expect(open(repack(text)).reading).toMatchObject({ state: 'wrong', line: 'text', text })
    }
    const extra = snack.text.replace('{"body"', '{"a":1,"body"')
    expect(open(repack(extra)).reading).toMatchObject({ state: 'right', text: extra })
    const wrongDomain = repack(snack.text, undefined, 'device')
    expect(() => lock.open(current, label, { ...signer, as: 'person' }, wrongDomain, {})).toThrow()
    expect(() => open(repack(v.entries[0]!.text))).toThrow()
    expect(open(repack('{"form":2}')).reading.state).toBe('newer')
  })
  it('rejects malformed label fields before they become part of a line', () => {
    for (const change of [
      { series: series.toUpperCase() },
      { id: person + ' ' },
      { number: 0 },
      { number: 1.5 },
      { number: 2 ** 53 },
    ]) {
      const bad = { ...label, ...change }
      expect(() => lock.fingerprint(snack.seen, bad)).toThrow()
      expect(() => lock.lock(current, bad, signer, read(snack.text), {})).toThrow()
    }
  })
  it('applies both bounds and remembers each previous cost separately', () => {
    for (const [memoryMiB, passes] of [
      [63, 3],
      [64, 2],
      [1025, 3],
      [64, 11],
      [64, 3.5],
      [64.5, 3],
      [NaN, 3],
      [64, Infinity],
    ] as const) {
      expect(() =>
        lock.password(v.password, { ...settings, memoryMiB, passes }, undefined),
      ).toThrow()
    }
    for (const last of [
      { memoryMiB: 65, passes: 3 },
      { memoryMiB: 64, passes: 4 },
    ]) {
      expect(() => lock.password(v.password, settings, last)).toThrow()
    }
    expect(() => lock.password(v.password, { ...settings, salt: 'aa' }, undefined)).toThrow()
    expect(() => lock.newPassword(v.password, { memoryMiB: 63, passes: 3 })).toThrow()
    expect(() => lock.newPassword(v.password, { memoryMiB: 256, passes: 11 })).toThrow()
    expect(() => lock.password('\ud800', settings, undefined)).toThrow()
  })
  it('opens the same user key both ways, normalizing accents and spaces', () => {
    const password = lock.password('Made\u2002up: Pin\u0303ata Cafe\u0301', settings, settings)
    const recovery = lock.recovery(v.paper.toLowerCase().replaceAll(' ', '-').replace('1', 'L'))
    for (const [keys, expected] of [
      [password, v.fromPassword],
      [recovery, v.fromRecovery],
    ] as const) {
      expect(keys).toMatchObject({ lock: expected.lock, signIn: expected.signIn })
      expect(lock.openUser(person, keys, bytes(expected.wrapped))).toBe(user)
      expect(() => lock.openUser(device, keys, bytes(expected.wrapped))).toThrow()
      expect(() => lock.openUser(person, keys, flip(bytes(expected.wrapped)))).toThrow()
    }
    expect(() =>
      lock.openUser(person, { ...password, way: 'recovery' }, bytes(v.fromPassword.wrapped)),
    ).toThrow()
    expect(lock.recovery('oiL' + '0'.repeat(21))).toEqual(lock.recovery('011' + '0'.repeat(21)))
    for (const bad of ['0'.repeat(23), 'U'.repeat(24), v.paper + '0'])
      expect(() => lock.recovery(bad)).toThrow()
  })
  it('changes only the password lock and salt, leaving even the ring bytes alone', () => {
    const { settings: next, keys } = lock.newPassword('made up again', undefined)
    expect(next).toMatchObject({ memoryMiB: 256, passes: 3 })
    expect(next.salt).not.toBe(settings.salt)
    const wrapped = lock.lockUser(person, keys, user)
    expect(wrapped).toHaveLength(72)
    const back = lock.openUser(person, lock.password('made up again', next, settings), wrapped)
    expect(lock.openRing(back, person, 1, bytes(v.lockedRing), undefined)).toEqual(ring)
    expect(
      lock.newPassword('another invented password', { memoryMiB: 257, passes: 4 }).settings,
    ).toMatchObject({ memoryMiB: 257, passes: 4 })
    expect(lock.openUser(person, lock.recovery(v.paper), bytes(v.fromRecovery.wrapped))).toBe(back)
  })
  it('binds a ring to its owner and number and keeps unknown fields', () => {
    const fresh = { ...ring, number: 2, more: { z: 2, a: 1 } }
    const locked = lock.lockRing(user, fresh, ring)
    expect(lock.openRing(user, person, 2, locked, ring)).toEqual(fresh)
    expect(() => lock.openRing(user, person, 1, locked, ring)).toThrow()
    expect(() => lock.openRing(user, device, 2, locked, ring)).toThrow()
    expect(() => lock.openRing(user, person, 2, flip(locked), ring)).toThrow()
    expect(() => lock.openRing(user, person, 1, bytes(v.lockedRing), fresh)).toThrow()
    expect(() => lock.lockRing(user, { ...fresh, number: 1 }, ring)).toThrow()
    const keys = book.keys
    for (const changed of [
      [],
      [...keys, ...keys],
      [{ ...keys[0]!, key: user }],
      [{ ...keys[0]!, id: person }],
    ]) {
      const other = { ...fresh, books: [{ ...book, keys: changed }] }
      expect(() => lock.lockRing(user, other, ring)).toThrow()
    }
    expect(() =>
      lock.lockRing(
        user,
        { ...fresh, person: { ...ring.person, keys: [{ ...signing, seed: user }] } },
        ring,
      ),
    ).toThrow()
  })
  it('checks even a newer ring against old public keys and book keys when opening', () => {
    const prior = { id: signing.id, public: signing.public }
    const next = { id: device, public: phonePublic, seed: phoneSeed }
    const extend = (keys: Ring['person']['keys']) => ({
      ...ring,
      number: 2,
      person: { id: person, keys },
    })
    const valid = extend([prior, next])
    const locked = lock.lockRing(user, valid, ring)
    expect(lock.openRing(user, person, 2, locked, ring)).toEqual(valid)
    for (const changed of [
      extend([{ ...prior, public: phonePublic }, next]),
      extend([next]),
      { ...valid, books: [] },
      { ...valid, books: [{ ...book, keys: [{ ...book.keys[0]!, key: user }] }] },
    ]) {
      const incoming = lock.lockRing(user, changed, undefined)
      expect(() => lock.openRing(user, person, 2, incoming, ring)).toThrow()
    }
    for (const bad of [
      extend([signing, next]),
      extend([prior, { ...next, id: current.id }]),
      { ...valid, books: [book, book] },
      { ...valid, extra: null },
    ])
      expect(() => lock.lockRing(user, bad, undefined)).toThrow()
  })
  it('never relays a library error, readable text or key, or logs anything', () => {
    const logs = (['debug', 'log', 'info', 'warn', 'error'] as const).map((k) =>
      vi.spyOn(console, k),
    )
    try {
      const secret = new Error(v.password + user + snack.text)
      const bad = {
        ...label,
        get id(): string {
          throw secret
        },
      }
      for (const run of [
        () => open(box, bad),
        () => open(box, label, { ...current, key: v.password }),
        () => lock.recovery(user),
        () => lock.password(snack.text, settings, { memoryMiB: 256, passes: 3 }),
      ]) {
        expect(run).toThrow(/^encryption failed$/)
      }
      for (const log of logs) expect(log).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
    }
  })
})

// Independently assemble incoming cases that a local writer would never produce.
function pack(data: Uint8Array, line = sixth.label): Locked {
  const nonce = s.randombytes_buf(24)
  const locked = s.crypto_aead_xchacha20poly1305_ietf_encrypt(
    data,
    line,
    null,
    nonce,
    bytes(current.key),
  )
  return { form: 1, nonce, locked }
}
function repack(input: string | Uint8Array, signature?: string, domain = 'entry', l = label) {
  const text = typeof input === 'string' ? s.from_string(input) : input
  const prefix = s.from_string(`itabi ${domain} 1 ${l.book} ${l.id} ${signing.id}\n`)
  const sig =
    signature === undefined
      ? s.crypto_sign_detached(
          new Uint8Array([...prefix, ...text]),
          s.crypto_sign_seed_keypair(bytes(phoneSeed)).privateKey,
        )
      : bytes(signature)
  const data = s.pad(new Uint8Array([...sig, ...bytes(signing.id), ...text]), 512)
  return pack(data, `itabi lock 1 ${l.book} ${l.id} ${l.device} ${l.series} ${l.number} ${l.key}`)
}
