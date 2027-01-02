import { randomBytes } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { readFileSync } from 'node:fs'

import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { drizzle } from 'drizzle-orm/node-postgres'
import sodium from 'libsodium-wrappers-sumo'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, onTestFinished, test } from 'vitest'

import { forWeb } from '../../parts/encryption/index.ts'
import vectors from '../../parts/encryption/vectors/section-8.json' with { type: 'json' }
import { testDatabase } from '../testing/database.ts'
import { openList, prepare, Refused, type Placed, type Sent } from './index.ts'
import journal from './migrations/meta/_journal.json' with { type: 'json' }
import * as tables from './tables.ts'

let server: Awaited<ReturnType<typeof testDatabase>>
let list: Awaited<ReturnType<typeof openList>>
beforeAll(async () => {
  server = await testDatabase()
  await prepare(server.pool)
  list = await openList(server.pool)
})
afterAll(() => server?.close())

const id = () => randomBytes(16).toString('hex')
/** One device that writes into a book. Its entries hold made-up bytes, because the server cannot tell */
const writer = (book: string) => {
  const device = id()
  const series = id()
  const key = id()
  let number = 0
  return (): Sent => ({
    label: { book, id: id(), device, series, number: ++number, key },
    form: 1,
    nonce: new Uint8Array(randomBytes(24)),
    locked: new Uint8Array(randomBytes(528)),
    note: { sender: device, place: 0, print: '0'.repeat(64), signature: 'ab'.repeat(64) },
  })
}
const some = (count: number, next: () => Sent) => Array.from({ length: count }, next)
const label = (entry: Sent, changed: object) => ({
  ...entry,
  label: { ...entry.label, ...changed },
})
const all = async (book: string, from = list) => {
  const read: Placed[] = []
  for (;;) {
    const page = await from.after(book, read.length)
    expect(page.length).toBeLessThanOrEqual(50)
    read.push(...page)
    if (page.length < 50) return read
  }
}
/** The fingerprint for each place, worked out here from the line in decision 0001, section 6 */
const prints = (read: { label: Sent['label'] }[]) => {
  let before = '0'.repeat(64)
  return read.map(({ label: l }) => {
    const line = `itabi list 1 ${before} ${l.book} ${l.id} ${l.device} ${l.series} ${l.number}`
    return (before = sodium.crypto_generichash(32, line, null, 'hex'))
  })
}
const refused = (reason: string) => expect.objectContaining({ constructor: Refused, reason })

describe('adding and reading', () => {
  test('gives back what was sent, in order, from any place, in pages of 50', async () => {
    const book = id()
    const next = writer(book)
    const sent = some(120, next)
    sent[7]!.note = null
    expect(await list.add(book, sent.slice(0, 50))).toEqual(sent.slice(0, 50).map((_, i) => i + 1))
    await list.add(book, sent.slice(50, 100))
    await list.add(book, sent.slice(100))
    const read = await all(book)
    expect(read).toMatchObject(sent)
    expect(read.map(({ place }) => place)).toEqual(sent.map((_, i) => i + 1))
    expect(await list.after(book, 37)).toEqual(read.slice(37, 87))
    expect(await list.after(book, 120)).toEqual([])
  })

  test('keeps books apart', async () => {
    const [one, two] = [id(), id()]
    const entry = writer(one)()
    await list.add(one, [entry])
    expect(await list.add(two, [label(entry, { book: two })])).toEqual([1])
    expect(await all(one)).toHaveLength(1)
    expect(await list.after(id(), 0)).toEqual([])
  })
})

describe('sending again', () => {
  test('an entry that is there is not added again, whoever sends it', async () => {
    const book = id()
    const next = writer(book)
    const sent = some(3, next)
    await list.add(book, sent)
    const before = await all(book)
    // Another device passes it on: locked anew, with a note of its own
    const again = sent.map((entry) => ({ ...writer(book)(), label: entry.label }))
    expect(await list.add(book, [...again, next()])).toEqual([1, 2, 3, 4])
    expect((await all(book)).slice(0, 3)).toEqual(before)
    expect(await all(book)).toHaveLength(4)
    // Under numbers of its own it says that the two lists differ
    const other = writer(book)()
    await expect(list.add(book, [label(other, { id: sent[0]!.label.id })])).rejects.toEqual(
      refused('differs'),
    )
    expect(await all(book)).toHaveLength(4)
  })

  test('the same entries from several devices at the same moment count once', async () => {
    const book = id()
    const sent = some(20, writer(book))
    // Each locks them anew and has a note of its own
    const copies = some(6, writer(book)).map(({ note }) =>
      sent.map((entry) => ({ ...entry, nonce: new Uint8Array(randomBytes(24)), note })),
    )
    expect(await Promise.all(copies.map((copy) => list.add(book, copy)))).toEqual(
      Array(6).fill(sent.map((_, i) => i + 1)),
    )
    const read = await all(book)
    expect(read).toHaveLength(20)
    // What stands there is one request as a whole
    const first = copies.find((copy) => copy[0]!.note!.sender === read[0]!.note!.sender)
    expect(read).toMatchObject(first!)
  })

  test('two devices that fill the same hole under numbers of their own: one does, the other compares', async () => {
    const book = id()
    const lost = some(5, writer(book))
    const devices = [writer(book), writer(book)].map((next) =>
      lost.map((entry) => {
        const { series, number } = next().label
        return label(entry, { series, number })
      }),
    )
    const ran = await Promise.allSettled(devices.map((sent) => list.add(book, sent)))
    expect(ran).toContainEqual({ status: 'fulfilled', value: [1, 2, 3, 4, 5] })
    expect(ran).toContainEqual({ status: 'rejected', reason: refused('differs') })
    const read = await all(book)
    expect(read.map((entry) => entry.label.id)).toEqual(lost.map((entry) => entry.label.id))
    // The refusal used up none of its numbers
    const { series } = devices
      .flat()
      .find((one) => one.label.series !== read[0]!.label.series)!.label
    expect(await list.add(book, [label(writer(book)(), { series })])).toEqual([6])
  })

  test('twice within one request counts once', async () => {
    const book = id()
    const entry = writer(book)()
    expect(await list.add(book, [entry, entry])).toEqual([1, 1])
    expect(await all(book)).toHaveLength(1)
  })
})

describe('a request that is cut off', () => {
  /** A list on one single connection, which breaks before or after the statement with that number. “unsent”: it stays open, and that one never leaves */
  const cutting = async (
    at?: number,
    moment?: string,
    { options } = server.pool,
    first = async () => {},
  ) => {
    const pool = new pg.Pool({ ...options, password: options.password, max: 1 })
    onTestFinished(() => pool.end())
    const statements: string[] = []
    pool.on('connect', (client) => {
      const query = client.query.bind(client) as (...asked: unknown[]) => Promise<unknown>
      const cut = async () => {
        const gone = new Promise((resolve) => client.once('end', resolve))
        const pid = (client as unknown as { processID: number }).processID
        await server.pool.query('select pg_terminate_backend($1)', [pid])
        await gone
      }
      const asks = async (...asked: [{ text: string }]) => {
        const now = statements.push(asked[0].text) === at
        if (now) await first()
        if (now && moment === 'before') await cut()
        if (now && moment === 'unsent') throw new Error('it took too long')
        const answer = await query(...asked)
        if (now && moment === 'after') {
          await cut()
          throw new Error('the answer is lost')
        }
        return answer
      }
      client.query = asks as unknown as typeof client.query
    })
    return { cutOff: await openList(pool), statements, pool }
  }

  test('adding takes eight statements, and the last one is the commit', async () => {
    const { cutOff, statements } = await cutting()
    const book = id()
    await cutOff.add(book, [writer(book)()])
    expect(statements).toHaveLength(8)
    expect([statements[0], statements[7]]).toEqual(['begin', 'commit'])
  })

  const moments = Array.from({ length: 8 }, (_, i) => i + 1).flatMap((at) => [
    ['before', at] as const,
    ['after', at] as const,
  ])
  test.each(moments)(
    '%s statement %i: all or nothing, and the same answer again',
    async (moment, at) => {
      const book = id()
      const next = writer(book)
      await list.add(book, some(2, next))
      const sent = some(5, next)
      const { cutOff } = await cutting(at, moment)
      await expect(cutOff.add(book, sent)).rejects.toThrow()
      const there = at === 8 && moment === 'after' ? 7 : 2
      expect(await all(book)).toHaveLength(there)
      expect(await list.print(book, 7)).toBe(there === 7 ? prints(await all(book))[6] : undefined)
      // It has one connection only, so this also shows that the broken one went back
      expect(await cutOff.add(book, sent)).toEqual([3, 4, 5, 6, 7])
      const read = await all(book)
      expect(read.slice(2)).toMatchObject(sent)
      expect(read.map(({ print }) => print)).toEqual(prints(read))
    },
  )

  test.each([
    ['before', 'begin', 5],
    ['before', 'commit', 11],
    ['after', 'commit', 11],
  ])('making the tables, cut off %s the %s, can be tried again', async (moment, statement, at) => {
    const { pool, close } = await testDatabase()
    onTestFinished(close)
    const { pool: one, cutOff, statements } = await cutting(at, moment, pool)
    await expect(prepare(one)).rejects.toThrow()
    expect(statements[at - 1]).toBe(statement)
    // On the same pool, which has one connection only
    await prepare(one)
    const book = id()
    expect(await cutOff.add(book, [writer(book)()])).toEqual([1])
  })

  test('two processes that make the tables at the same moment take turns, whatever happens in another database', async () => {
    const [{ pool, close }, other] = [await testDatabase(), await testDatabase()]
    onTestFinished(close)
    onTestFinished(other.close)
    // All the while, a third one is halfway through in a database of its own
    const [halfway, goOn] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    onTestFinished(() => goOn.resolve())
    const { pool: third } = await cutting(5, 'never', other.pool, () => {
      halfway.resolve()
      return goOn.promise
    })
    const elsewhere = prepare(third)
    await Promise.race([halfway.promise, elsewhere])

    /** Who has the lock of this database, or waits for it. Postgres lists those of all databases */
    const locks = async (granted: boolean) => {
      const { rows } = await pool.query(
        `select pid from pg_locks join pg_database on pg_database.oid = database
          where datname = current_database() and locktype = 'advisory' and objid = 103 and granted = $1`,
        [granted],
      )
      return rows.map(({ pid }) => pid as number)
    }
    const pidOf = (from: pg.Pool) =>
      new Promise<number>((resolve) =>
        from.once('connect', (client) =>
          resolve((client as unknown as { processID: number }).processID),
        ),
      )
    // The first has seen that there is nothing yet, and stops there until the second waits for it. Then it breaks
    const { pool: two } = await cutting(undefined, undefined, pool)
    const second = pidOf(two)
    let ran: Promise<void> | undefined
    let waiting: number[] = []
    let holding: number[] = []
    const { pool: one, statements } = await cutting(5, 'before', pool, async () => {
      let done = false
      ran = prepare(two).finally(() => (done = true))
      while (!done && !waiting.length) waiting = await locks(false)
      holding = await locks(true)
    })
    const first = pidOf(one)
    await expect(prepare(one)).rejects.toThrow()
    expect(statements[4]).toBe('begin')
    expect([holding, waiting]).toEqual([[await first], [await second]])
    await ran
    // Its connection is still open, and holds up nobody else
    expect([await locks(true), await locks(false)]).toEqual([[], []])
    const book = id()
    expect(await (await openList(pool)).add(book, [writer(book)()])).toEqual([1])
    goOn.resolve()
    await elsewhere
  })

  test('a transaction that could not be taken back does not hold up the next writer', async () => {
    const book = id()
    const next = writer(book)
    // The sixth statement is the rollback here
    const { cutOff, statements } = await cutting(6, 'unsent')
    await list.add(book, [next()])
    await expect(cutOff.add(book, [label(next(), { number: 3 })])).rejects.toThrow()
    expect(statements[5]).toBe('rollback')
    expect(await list.add(book, [label(next(), { number: 1, series: id() })])).toEqual([2])
  })
})

describe('what is refused changes nothing', () => {
  const book = id()
  const next = writer(book)
  const good = next()
  const strange = (changed: object): unknown => ({ ...good, ...changed })
  const fail = () => {
    throw new Error('sentinel')
  }
  /** A list that gives one length after the other, and then an error */
  const lengths = (...given: number[]) =>
    new Proxy(some(51, writer(book)) as unknown[], {
      get: (held, part) =>
        part === 'length' ? (given.length ? given.shift() : fail()) : Reflect.get(held, part),
    })
  const cases: [string, string, unknown[]][] = [
    ['nothing at all', 'batch', []],
    ['more than 50', 'batch', some(51, writer(book))],
    ['no list', 'batch', null as unknown as unknown[]],
    ['a list whose length is no number', 'batch', lengths(NaN)],
    ['an error while reading the length', 'batch', lengths()],
    ['no entry', 'label', [undefined]],
    ['a hole', 'label', Array(1)],
    ['a hole behind a good one', 'label', Object.assign(Array(2), [good])],
    ...(['label', 'nonce', 'locked', 'note'] as const).map((part): (typeof cases)[number] => [
      `an error while reading “${part}”`,
      'label',
      [Object.defineProperty({ ...good }, part, { enumerable: true, get: fail })],
    ]),
    ['an error while reading the book', 'label', [label(good, { book: { toString: fail } })]],
    [
      'an error inside the label',
      'label',
      [
        strange({
          label: Object.defineProperty({ ...good.label }, 'id', { enumerable: true, get: fail }),
        }),
      ],
    ],
    ['bytes that are none', 'label', [strange({ locked: Object.create(Uint8Array.prototype) })]],
    ['another book', 'label', [label(good, { book: id() })]],
    ['another book behind a good one', 'label', [good, label(next(), { book: id() })]],
    ...['book', 'id', 'device', 'series', 'key'].flatMap((part): typeof cases => [
      [`${part} missing`, 'label', [label(good, { [part]: undefined })]],
      [`${part} in capitals`, 'label', [label(good, { [part]: 'AB'.repeat(16) })]],
      [`${part} with a new line`, 'label', [label(good, { [part]: `${id()}\n` })]],
      [`${part} too short`, 'label', [label(good, { [part]: 'ab' })]],
    ]),
    ...[0, -1, 1.5, 2 ** 53, '1', null].map((number): (typeof cases)[number] => [
      `number ${JSON.stringify(number)}`,
      'label',
      [label(good, { number })],
    ]),
    ['something more in the label', 'label', [label(good, { amount: 1 })]],
    ['something more beside it', 'label', [strange({ text: 'readable' })]],
    ['another form of lock', 'label', [strange({ form: 2 })]],
    ['a short nonce', 'label', [strange({ nonce: new Uint8Array(23) })]],
    ['nothing locked', 'label', [strange({ locked: new Uint8Array() })]],
    ['text instead of bytes', 'label', [strange({ locked: 'text' })]],
    ['a note that is left out without a word', 'label', [strange({ note: undefined })]],
    ['a note without a signature', 'label', [strange({ note: { ...good.note, signature: '' } })]],
    ['a note with a place below 0', 'label', [strange({ note: { ...good.note, place: -1 } })]],
    ['a note with a place of -0', 'label', [strange({ note: { ...good.note, place: -0 } })]],
    ['one byte more than 256 KiB', 'large', [strange({ locked: new Uint8Array(262_145) })]],
    ['a number that leaves a gap', 'differs', [label(good, { number: 2 })]],
    ['a good one before a bad one', 'differs', [good, label(next(), { number: 3 })]],
    ['one number for two', 'differs', [good, label(good, { id: id() })]],
  ]
  test.each(cases)('%s', async (_, reason, batch) => {
    await expect(list.add(book, batch)).rejects.toEqual(refused(reason))
    expect(await server.pool.query('select from books where id = $1', [book])).toMatchObject({
      rowCount: 0,
    })
  })

  test('a list that gets longer after its length was read adds what it had then', async () => {
    expect(await list.add(book, lengths(1, 51, 51))).toEqual([1])
    expect(await all(book)).toHaveLength(1)
  })

  test('a number that the list has for another entry', async () => {
    const own = id()
    const entry = writer(own)()
    await list.add(own, [entry])
    for (const changed of [{ id: id() }, { device: id() }])
      await expect(list.add(own, [label(entry, changed)])).rejects.toEqual(refused('differs'))
    expect(await all(own)).toHaveLength(1)
  })

  test('256 KiB is taken, and comes back whole', async () => {
    const own = id()
    // Part of a larger piece of memory, as a request may hold it
    const locked = new Uint8Array(randomBytes(262_154)).subarray(5, 262_149)
    const entry = { ...writer(own)(), locked }
    await list.add(own, [entry])
    const [read] = await list.after(own, 0)
    expect(read!.locked).toHaveLength(262_144)
    expect(read!.locked).toEqual(locked)
  })

  test.each([-1, -0, 0.5, 2 ** 53, NaN, '1', undefined])('reading from place %s', async (from) => {
    await expect(list.after(book, from as number)).rejects.toEqual(refused('place'))
    await expect(list.print(book, from as number)).rejects.toEqual(refused('place'))
  })
  test.each(['', 'a', `${'a'.repeat(31)}\0`])('reading a book called %j', async (name) => {
    await expect(list.after(name, 0)).rejects.toEqual(refused('place'))
    await expect(list.print(name, 0)).rejects.toEqual(refused('place'))
  })
})

describe('bytes that the caller uses again', () => {
  /** What a device locks, in memory that can change its size */
  const own = async () => {
    const lock = await forWeb()
    const key = { book: id(), ...vectors.ring.books[0]!.keys[0]! }
    const signer = { person: id(), as: 'person', seed: vectors.phoneSeed } as const
    const named = { ...writer(key.book)().label, key: key.id }
    const text = JSON.parse(vectors.entries[0]!.text)
    const made = lock.lock(key, { ...named, device: text.by }, signer, text, {})
    const sent = { label: { ...named, device: text.by }, ...made, note: null }
    const opens = (read: Placed) => lock.open(key, read.label, read, {}).reading.text
    return { book: key.book, sent, opens }
  }

  test.each<[string, (bytes: Uint8Array<ArrayBuffer>) => void]>([
    ['emptied', (bytes) => bytes.fill(0)],
    ['made longer', ({ buffer }) => buffer.resize(300_000)],
    ['made shorter', ({ buffer }) => buffer.resize(1)],
  ])('%s right after the call, they are kept as they were', async (_, change) => {
    const { book, sent, opens } = await own()
    const mine = (bytes: Uint8Array) => {
      const held = new Uint8Array(new ArrayBuffer(bytes.length, { maxByteLength: 300_000 }))
      held.set(bytes)
      return held
    }
    const [nonce, locked] = [mine(sent.nonce), mine(sent.locked)]
    const adding = list.add(book, [{ ...sent, nonce, locked }])
    change(nonce)
    change(locked)
    expect(await adding).toEqual([1])
    // And the clean one, sent again
    expect(await list.add(book, [sent])).toEqual([1])
    const read = await all(book)
    expect(read).toMatchObject([sent])
    expect(opens(read[0]!)).toBe(vectors.entries[0]!.text)
  })

  test('a label and a list that change after the call change nothing either', async () => {
    const book = id()
    const next = writer(book)
    const sent = some(3, next)
    const held = structuredClone(sent)
    const adding = list.add(book, held)
    Object.assign(held[0]!.label, { id: 'changed', number: 9 })
    Object.assign(held[1]!.note!, { place: -1, text: 'readable' })
    held.length = 2
    expect(await adding).toEqual([1, 2, 3])
    expect(await all(book)).toMatchObject(sent)
  })

  test('one that grows while it is read is measured as it is written', async () => {
    const book = id()
    const buffer = new ArrayBuffer(262_144, { maxByteLength: 262_145 })
    const entry = { ...writer(book)(), locked: new Uint8Array(buffer) }
    // “note” is read after the bytes
    const grows = Object.defineProperty({ ...entry }, 'note', {
      enumerable: true,
      get: () => (buffer.resize(262_145), null),
    })
    expect(await list.add(book, [grows])).toEqual([1])
    expect((await all(book))[0]!.locked).toHaveLength(262_144)
  })
})

describe('the fingerprint', () => {
  const book = vectors.ring.books[0]!
  const labels = vectors.entries.map((entry) => ({
    book: book.id,
    id: entry.id,
    device: vectors.device,
    series: vectors.series,
    number: entry.number,
    key: book.keys[0]!.id,
  }))

  test('is that of the ten entries in decision 0001, for every place', async () => {
    const next = writer(book.id)
    // In two goes, so that the second starts from what the first left
    for (const part of [labels.slice(0, 4), labels.slice(4)])
      await list.add(
        book.id,
        part.map((one) => ({ ...next(), label: one })),
      )
    expect(await list.print(book.id, 0)).toBe('0'.repeat(64))
    for (const [i, entry] of vectors.entries.entries())
      expect(await list.print(book.id, i + 1)).toBe(entry.print)
    expect(await list.print(book.id, 11)).toBeUndefined()
    expect((await all(book.id)).map(({ print }) => print)).toEqual(
      vectors.entries.map(({ print }) => print),
    )
  })

  test('an entry that a device locked opens again after the list', async () => {
    const lock = await forWeb()
    const own = { book: id(), ...book.keys[0]! }
    const entry = { ...labels[0]!, book: own.book }
    const signer = { person: id(), as: 'person', seed: vectors.phoneSeed } as const
    const text = JSON.parse(vectors.entries[0]!.text)
    await list.add(own.book, [
      { label: entry, ...lock.lock(own, entry, signer, text, {}), note: null },
    ])
    const [read] = await list.after(own.book, 0)
    expect(lock.open(own, read!.label, read!, {}).reading.text).toBe(vectors.entries[0]!.text)
  })
})

describe('eight writers and one reader', () => {
  /**
   * Reads on all the time while eight devices add 400 each, and gives how many it never saw. Each writer adds ten at a time.
   * If one of them or the reader fails, all the others stop and the test fails with that error
   */
  const race = async (
    start: (
      pool: pg.Pool,
      passed: (place: number) => Promise<void>,
    ) => Promise<(book: string, ten: Sent[]) => Promise<void>>,
  ) => {
    const { pool, close } = await testDatabase()
    onTestFinished(close)
    await prepare(pool)
    // As in the trial, one commit in ten takes a little longer, so that another one can overtake it
    await pool.query(`
      create function slow() returns trigger language plpgsql as
        'begin if new.place % 10 = 0 then perform pg_sleep(0.001); end if; return null; end';
      create constraint trigger slow after insert on entries
        deferrable initially deferred for each row execute function slow()`)
    let place = 0
    const reader = new EventEmitter()
    const stop = new AbortController()
    const { signal } = stop
    /** Until the reader is past that place. It never goes back */
    const passed = async (one: number) => {
      while (place <= one) await once(reader, 'moved', { signal })
    }
    const add = await start(pool, passed)
    const from = await openList(pool)
    const book = id()
    const seen = new Set<string>()
    let writing = true
    const read = async () => {
      for (;;) {
        signal.throwIfAborted()
        const last = !writing
        const page = await from.after(book, place)
        for (const entry of page) {
          seen.add(entry.label.id)
          place = entry.place
        }
        reader.emit('moved')
        if (last && !page.length) return
      }
    }
    const write = async () => {
      const next = writer(book)
      for (let n = 0; n < 400; n += 10) {
        signal.throwIfAborted()
        await add(book, some(10, next))
      }
    }
    const failed = (error: unknown) => stop.abort(error)
    const written = Promise.all(Array.from({ length: 8 }, () => write().catch(failed)))
    // Everyone is done before the database closes
    await Promise.all([written.then(() => (writing = false)), read().catch(failed)])
    signal.throwIfAborted()
    return { missed: 3200 - seen.size, read: await all(book, from) }
  }

  // Up to 10 seconds on a busy Mac, and GitHub can need six times as long
  test('the reader misses none of 3,200 entries, and the list has no gap', async () => {
    const { missed, read } = await race(async (pool) => {
      const own = await openList(pool)
      return async (book, ten) => {
        for (const entry of ten) await own.add(book, [entry])
      }
    })
    expect(missed).toBe(0)
    expect(read.map(({ place }) => place)).toEqual(Array.from({ length: 3200 }, (_, i) => i + 1))
    expect(new Set(read.map(({ label }) => label.id)).size).toBe(3200)
    expect(read.map(({ print }) => print)).toEqual(prints(read))
  }, 180_000)

  // As long
  test('without the lock, the same reader misses every place that is filled after it has passed', async () => {
    const { missed } = await race(async (pool, passed) => {
      await pool.query('create sequence places')
      const put = async (entry: Sent, hold?: (place: number) => Promise<void>) => {
        const { label, note, ...rest } = entry
        const client = await pool.connect()
        try {
          await drizzle(client).transaction(async (tx) => {
            await tx.insert(tables.books).values({ id: label.book }).onConflictDoNothing()
            const { rows } = await client.query("select nextval('places')::int as place")
            const { place } = rows[0]
            await tx.insert(tables.entries).values({ ...label, ...rest, note, place, print: '' })
            await hold?.(place)
          })
        } finally {
          client.release()
        }
      }
      return async (_, ten) => {
        for (const entry of ten.slice(0, 8)) await put(entry)
        // The ninth is held back until the reader is past it. The tenth gets a later place and is there first, on a connection
        // of its own. So each writer overtakes itself, and nothing depends on time or on another writer
        await put(ten[8]!, async (place) => {
          await put(ten[9]!)
          await passed(place)
        })
      }
    })
    // One in ten
    expect(missed).toBeGreaterThanOrEqual(320)
  }, 180_000)
})

test('each statement of the migrations is what drizzle-kit makes of the tables, but for the space around it', async () => {
  const folder = 'packages/server/list/migrations'
  let before = generateDrizzleJson({})
  for (const { idx, tag } of journal.entries) {
    const meta = `${folder}/meta/${String(idx).padStart(4, '0')}_snapshot.json`
    const after = JSON.parse(readFileSync(meta, 'utf8'))
    const held = readFileSync(`${folder}/${tag}.sql`, 'utf8').split('--> statement-breakpoint')
    const made = await generateMigration(before, after)
    expect(held.map((one) => one.trim())).toEqual(made.map((one) => one.trim()))
    before = after
  }
  expect(await generateMigration(before, generateDrizzleJson(tables, before.id))).toEqual([])
})
