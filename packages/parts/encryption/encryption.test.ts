import s from 'libsodium-wrappers-sumo'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import { readEntry, type Reading } from '../../core/index.ts'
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
const owner = {
  person: signing.id,
  as: 'person',
  seed: signing.seed!,
  public: signing.public,
} as const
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

// It works out the lock of the app for real. GitHub's computers took up to three times as long as a Mac
const SLOW = { timeout: 60_000 }

describe.each([
  ['web', web],
  ['tests', test],
] as const)('%s', (_, lock) => {
  const open = (b = box, l = label, key = current) => lock.open(key, l, b, {})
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
      const who = sample.number === 1 ? owner : signer
      // The fifth kind belongs to the categories feature. Read it as an older app would.
      const b =
        sample.number === 5
          ? repack(sample.text, sample.signature, 'entry', l)
          : lock.lock(current, l, who, read(sample.text), {})
      const copy = open(b, l)
      const reading = copy.check(who)
      expect(reading).toMatchObject({ signatureFits: true, writerFits: true })
      expect(copy.signature).toBe(sample.signature)
      expect(reading.text).toBe(sample.text)
      expect(reading.state).toBe(sample.number === 5 ? 'unknown' : 'right')
      expect(b.locked.length).toBe([7, 8].includes(l.number) ? 1040 : 528)
      expect(
        copy.check({ ...who, as: who.as === 'person' ? 'device' : 'person' }).signatureFits,
      ).toBe(false)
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
      expect(open().check({ ...signer, ...change }).signatureFits).toBe(false)
    }
    expect(() => lock.lock(current, label, signer, read(v.entries[0]!.text), {})).toThrow()
  })
  it('refuses to write a label for a different writer, book or book key', () => {
    for (const change of [{ device: person }, { book: person }, { key: person }]) {
      expect(() =>
        lock.lock(current, { ...label, ...change }, signer, read(snack.text), {}),
      ).toThrow()
    }
  })
  it('withholds an entry until checked, even when its text is right', () => {
    const copy = open()
    expect(copy.person).toBe(signing.id)
    expect(copy.reading.state).toBe('right')
    expect(copy.reading).not.toHaveProperty('entry')
    expectTypeOf(copy.reading).not.toExtend<Reading>()
    expectTypeOf(copy.reading).not.toHaveProperty('entry')
    if (copy.reading.raw) Object.assign(copy.reading.raw, { by: person })
    const checked = copy.check(signer)
    expectTypeOf(checked).not.toExtend<Reading>()
    expect(checked).toMatchObject({ state: 'right', entry: read(snack.text) })
    const bad = open(repack(snack.text, '00'.repeat(64)))
    expect(bad.reading.state).toBe('right')
    expect(bad.reading).not.toHaveProperty('entry')
    expect(bad.check(signer)).toMatchObject({ signatureFits: false, writerFits: true })
    expect(bad.check(signer)).not.toHaveProperty('entry')
  })
  it('keeps newer forms, unknown signers and missing features visible before checking', () => {
    const text = v.entries[0]!.text.replace('"form":1', '"form":2')
    const copy = open(repack(text, undefined, 'device', label, owner.seed))
    expect(copy.reading).toEqual({ state: 'newer', text })
    expect(copy.check(owner)).toEqual({
      ...copy.reading,
      signatureFits: true,
      writerFits: undefined,
    })
    expect(copy.check(signer).signatureFits).toBe(false)
    for (const original of [text, snack.text]) {
      const unknown = open(
        repack(original, '00'.repeat(64), 'entry', label, phoneSeed, 512, person),
      )
      expect(unknown.person).toBe(person)
      expect(unknown.reading.state).toBe(original === text ? 'newer' : 'right')
      expect(unknown.check({ ...signer, person }).signatureFits).toBe(false)
    }
    const missing = snack.text.replace('"written":', '"must":["future"],"written":')
    expect(open(repack(missing)).reading.state).toBe('missing')
  })
  it('leaves length and depth to the core and accepts changed padding', () => {
    const large = JSON.stringify({ a: 'x'.repeat(65529) })
    for (const text of [large, large + large]) {
      const copy = open(repack(text))
      expect(copy.reading).toEqual({ state: 'wrong', line: 'text', text })
      expect(copy.check(signer)).toEqual({
        ...copy.reading,
        signatureFits: true,
        writerFits: undefined,
      })
    }
    const deep = v.entries[0]!.text.replace(
      '"body":{',
      '"body":{"a":' + '['.repeat(17) + ']'.repeat(17) + ',',
    )
    const record = open(repack(deep, undefined, 'device', label, owner.seed))
    expect(record.check(owner)).toMatchObject({
      state: 'wrong',
      line: 'text',
      text: deep,
      signatureFits: true,
    })
    const full = snack.text.replace(
      '{"body"',
      '{"a":"' + 'x'.repeat(65536 - s.from_string(snack.text).length - 7) + '","body"',
    )
    expect(s.from_string(full)).toHaveLength(65536)
    const largerBlock = repack(full, undefined, 'entry', label, phoneSeed, 1024)
    expect(largerBlock.locked.length).toBeGreaterThan(66064)
    expect(open(largerBlock).check(signer)).toMatchObject({ state: 'right', text: full })
  })
  it('checks the original bytes and domain even when the outer lock is valid', () => {
    for (const b of [
      repack(snack.text, '00'.repeat(64)),
      repack(snack.text, ''),
      repack(snack.text + ' ', snack.signature),
      repack(snack.text, undefined, 'device'),
      repack(v.entries[0]!.text),
    ]) {
      const result = open(b).check(signer)
      expect(result.signatureFits).toBe(false)
      expect(result).not.toHaveProperty('entry')
    }
    const mismatch = open(repack(snack.text.replace(device, person))).check(signer)
    expect(mismatch).toMatchObject({ signatureFits: true, writerFits: false })
    expect(mismatch).not.toHaveProperty('entry')
    const unreadable = open(repack(snack.text.replace(device, '?'))).check(signer)
    expect(unreadable).toMatchObject({ signatureFits: true, writerFits: undefined, state: 'wrong' })
    for (const b of [pack(new Uint8Array(512)), pack(s.pad(new Uint8Array(79), 512))])
      expect(() => open(b)).toThrow()
    for (const text of ['\ufeff' + snack.text, snack.text + ' ', 'x'.repeat(65536)]) {
      expect(open(repack(text)).reading).toMatchObject({ state: 'wrong', line: 'text', text })
    }
    const extra = snack.text.replace('{"body"', '{"a":1,"body"')
    expect(open(repack(extra)).reading).toMatchObject({ state: 'right', text: extra })
    const wrongDomain = repack(snack.text, undefined, 'device')
    expect(open(wrongDomain).check({ ...signer, as: 'person' }).signatureFits).toBe(false)
    expect(open(repack('{"form":2}')).reading.state).toBe('newer')
  })
  it('keeps invalid UTF-8 as wrong without inventing text or interrupting a list', () => {
    const data = s.from_string(snack.text)
    data[data.indexOf('P'.charCodeAt(0))] = 255
    // Replacing the bad byte would produce an otherwise valid entry.
    expect(readEntry(new TextDecoder().decode(data), {}).state).toBe('right')
    const copies = [open(), open(repack(data)), open()]
    expect(copies.map((c) => c.reading.state)).toEqual(['right', 'wrong', 'right'])
    expect(copies.map((c) => c.check(signer).state)).toEqual(['right', 'wrong', 'right'])
    for (const signature of [undefined, '00'.repeat(64)]) {
      const copy = open(repack(data, signature))
      const result = copy.check(signer)
      expect(result.signatureFits).toBe(signature === undefined)
      expect(result.writerFits).toBeUndefined()
      for (const reading of [copy.reading, result]) {
        expect(reading).toMatchObject({ state: 'wrong', line: 'text' })
        expect(reading.text).toBeUndefined()
        expectTypeOf(reading.text).toEqualTypeOf<string | undefined>()
        expect(reading).not.toHaveProperty('entry')
      }
    }
  })
  it('reports the person signature separately from the writer on the label', () => {
    const record = v.entries[0]!
    const altered = s.to_hex(flip(bytes(record.signature)))
    for (const writerFits of [true, false]) {
      const l = { ...labelFor(record), device: writerFits ? device : person }
      for (const signatureFits of [true, false]) {
        const b = repack(record.text, signatureFits ? record.signature : altered, 'device', l)
        const result = open(b, l).check(owner)
        expect(result).toMatchObject({
          signatureFits,
          writerFits,
          state: 'right',
          raw: { body: { key: phonePublic } },
        })
        if (result.signatureFits && result.writerFits) {
          expectTypeOf(result).toExtend<Reading>()
          expect(result).toHaveProperty('entry', read(record.text))
        } else {
          expectTypeOf(result).not.toExtend<Reading>()
          expect(result).not.toHaveProperty('entry')
        }
      }
    }
  })
  it('locks the original bytes again without a seed, even for disputed or unreadable copies', () => {
    const next = { ...current, id: person, key: lock.newKey() }
    const changed = { ...label, key: next.id, series: signing.id, number: 1 }
    const original = { ...label }
    const copy = open(box, original)
    original.id = person
    expect(copy.check(signer).state).toBe('right')
    for (const [key, l] of [
      [next, label],
      [next, { ...changed, device: person }],
      [next, { ...changed, id: person }],
      [
        { ...next, book: person },
        { ...changed, book: person },
      ],
      [current, changed],
    ] as const)
      expect(() => copy.relock(key, l)).toThrow()
    for (const b of [
      box,
      repack('{"form":2}', '00'.repeat(64), 'entry', label, phoneSeed, 1024, person),
      repack('x'.repeat(100000)),
      repack(snack.text + ' '),
      repack('\ufeff' + snack.text),
      repack(snack.text.replace(device, person)),
      repack(snack.text.replace('"expense"', '"future"')),
      repack(snack.text.replace('"written":', '"must":["future"],"written":')),
      repack(Uint8Array.of(255)),
    ]) {
      const opened = open(b)
      const again = opened.relock(next, changed)
      expect(again.nonce).not.toEqual(opened.relock(next, changed).nonce)
      expect(contents(again, changed, next.key)).toEqual(contents(b, label, current.key))
      const back = open(again, changed, next)
      expect(back.person).toBe(opened.person)
      expect(back.signature).toBe(opened.signature)
      if (b === box)
        expect(back.check(signer)).toEqual({
          ...readEntry(snack.text, {}),
          signatureFits: true,
          writerFits: true,
        })
    }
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
  it('changes only the password lock and salt, leaving even the ring bytes alone', SLOW, () => {
    const { settings: next, keys } = lock.newPassword('made up again', undefined)
    expect(next).toMatchObject({ memoryMiB: 256, passes: 3 })
    expect(next.salt).not.toBe(settings.salt)
    const wrapped = lock.lockUser(person, keys, user)
    expect(wrapped).toHaveLength(72)
    const back = lock.openUser(person, lock.password('made up again', next, settings), wrapped)
    expect(lock.openRing(back, person, 1, bytes(v.lockedRing), undefined)).toEqual(ring)
    expect(lock.openUser(person, lock.recovery(v.paper), bytes(v.fromRecovery.wrapped))).toBe(back)
    // Only the costs count here, so libsodium is asked for them but does not work it out
    const hash = vi.spyOn(s, 'crypto_pwhash').mockReturnValue(new Uint8Array(32) as never)
    try {
      const last = { memoryMiB: 257, passes: 4 }
      const { settings: higher } = lock.newPassword('another invented password', last)
      expect(higher).toMatchObject({ memoryMiB: 257, passes: 4 })
      expect(hash).toHaveBeenCalledExactlyOnceWith(
        32,
        'another invented password',
        bytes(higher.salt),
        4,
        257 * 1048576,
        s.crypto_pwhash_ALG_ARGON2ID13,
      )
    } finally {
      vi.restoreAllMocks()
    }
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
  it('checks the ring form and book order independently of repeated IDs', () => {
    const first = { id: '0'.repeat(32), keys: [{ id: device, key: phoneSeed }] }
    expect(() => lock.lockRing(user, { ...ring, form: 2 as 1 }, undefined)).toThrow()
    expect(() => lock.lockRing(user, { ...ring, books: [book, first] }, undefined)).toThrow()
    expect(() => lock.lockRing(user, { ...ring, books: [first, book] }, undefined)).not.toThrow()
  })
  it('compares the inside of an authenticated ring to its line and canonical text', () => {
    const text = JSON.stringify(ring)
    const incoming = (body: string) => {
      const nonce = s.randombytes_buf(24)
      const data = s.pad(s.from_string(body), 512)
      const cipher = s.crypto_aead_xchacha20poly1305_ietf_encrypt(
        data,
        `itabi ring 1 ${person} 1`,
        null,
        nonce,
        bytes(user),
      )
      return lock.openRing(user, person, 1, new Uint8Array([...nonce, ...cipher]), undefined)
    }
    expect(incoming(text)).toEqual(ring)
    for (const bad of [
      text.replace('"number":1', '"number":2'),
      text.replace(person, device),
      text + ' ',
    ]) {
      expect(() => incoming(bad)).toThrow()
    }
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
    const otherPerson = { ...ring, person: { ...ring.person, id: device } }
    expect(() => lock.openRing(user, person, 2, locked, otherPerson)).toThrow()
    for (const changed of [
      extend([{ ...prior, public: phonePublic }, next]),
      extend([{ ...prior, id: series }, next]),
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
        () => open().relock(current, bad),
        () => open().check({ ...signer, public: v.password }),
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
function contents(b: Locked, l: Label, key: string) {
  const line = `itabi lock 1 ${l.book} ${l.id} ${l.device} ${l.series} ${l.number} ${l.key}`
  const data = s.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    b.locked,
    line,
    b.nonce,
    bytes(key),
  )
  return s.unpad(data, data.length)
}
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
function repack(
  input: string | Uint8Array,
  signature?: string,
  domain = 'entry',
  l = label,
  seed = phoneSeed,
  block = 512,
  personKey = signing.id,
) {
  const text = typeof input === 'string' ? s.from_string(input) : input
  const prefix = s.from_string(`itabi ${domain} 1 ${l.book} ${l.id} ${personKey}\n`)
  const sig =
    signature === undefined
      ? s.crypto_sign_detached(
          new Uint8Array([...prefix, ...text]),
          s.crypto_sign_seed_keypair(bytes(seed)).privateKey,
        )
      : bytes(signature)
  const data = s.pad(new Uint8Array([...sig, ...bytes(personKey), ...text]), block)
  return pack(data, `itabi lock 1 ${l.book} ${l.id} ${l.device} ${l.series} ${l.number} ${l.key}`)
}
