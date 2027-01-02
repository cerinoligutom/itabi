import { randomBytes } from 'node:crypto'

import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api'
import { drizzle } from 'drizzle-orm/node-postgres'
import sodium from 'libsodium-wrappers-sumo'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, onTestFinished, test } from 'vitest'

import { forWeb } from '../../parts/encryption/index.ts'
import vectors from '../../parts/encryption/vectors/section-8.json' with { type: 'json' }
import { testDatabase } from '../testing/database.ts'
import { openList, prepare, Refused, type Placed, type Sent } from './index.ts'
import snapshot from './migrations/meta/0000_snapshot.json' with { type: 'json' }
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
  const cutting = async (at?: number, moment?: string) => {
    const { options } = server.pool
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
    return { cutOff: await openList(pool), statements }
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
  const cases: [string, string, unknown[]][] = [
    ['nothing at all', 'batch', []],
    ['more than 50', 'batch', some(51, writer(book))],
    ['no entry', 'label', [undefined]],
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

  test.each([-1, 0.5, 2 ** 53, NaN, '1', undefined])('reading from place %s', async (from) => {
    await expect(list.after(book, from as number)).rejects.toEqual(refused('place'))
    await expect(list.print(book, from as number)).rejects.toEqual(refused('place'))
  })
  test.each(['', 'a', `${'a'.repeat(31)}\0`])('reading a book called %j', async (name) => {
    await expect(list.after(name, 0)).rejects.toEqual(refused('place'))
    await expect(list.print(name, 0)).rejects.toEqual(refused('place'))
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
  /** Reads on all the time while eight devices add 400 each, and gives how many it never saw */
  const race = async (
    start: (pool: pg.Pool) => Promise<(book: string, entry: Sent) => Promise<unknown>>,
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
    const add = await start(pool)
    const from = await openList(pool)
    const book = id()
    const seen = new Set<string>()
    let writing = true
    const read = async () => {
      for (let place = 0; ;) {
        const last = !writing
        const page = await from.after(book, place)
        for (const entry of page) {
          seen.add(entry.label.id)
          place = entry.place
        }
        if (last && !page.length) return
      }
    }
    const write = async () => {
      const next = writer(book)
      for (let n = 0; n < 400; n++) await add(book, next())
    }
    // Everyone is done before the database closes, also if one of them fails
    const written = Promise.allSettled(Array.from({ length: 8 }, write))
    const ran = await Promise.all([
      written.finally(() => (writing = false)),
      Promise.allSettled([read()]),
    ])
    expect(ran.flat().filter(({ status }) => status === 'rejected')).toEqual([])
    return { missed: 3200 - seen.size, read: await all(book, from) }
  }

  // About 4 seconds on a Mac, and GitHub needs up to six times as long
  test('the reader misses none of 3,200 entries, and the list has no gap', async () => {
    const { missed, read } = await race(async (pool) => {
      const own = await openList(pool)
      return (book, entry) => own.add(book, [entry])
    })
    expect(missed).toBe(0)
    expect(read.map(({ place }) => place)).toEqual(Array.from({ length: 3200 }, (_, i) => i + 1))
    expect(new Set(read.map(({ label }) => label.id)).size).toBe(3200)
    expect(read.map(({ print }) => print)).toEqual(prints(read))
  }, 60_000)

  // The same
  test('without the lock, the same reader misses some', async () => {
    const { missed } = await race(async (pool) => {
      await pool.query('create sequence places')
      return async (book, { label, note, ...rest }) => {
        const client = await pool.connect()
        try {
          await drizzle(client).transaction(async (tx) => {
            await tx.insert(tables.books).values({ id: book }).onConflictDoNothing()
            const { rows } = await client.query("select nextval('places')::int as place")
            const { place } = rows[0]
            await tx.insert(tables.entries).values({ ...label, ...rest, note, place, print: '' })
          })
        } finally {
          client.release()
        }
      }
    })
    expect(missed).toBeGreaterThan(0)
  }, 60_000)
})

test('the migrations make the tables as the code has them', async () => {
  const now = generateDrizzleJson(tables, snapshot.id)
  expect(await generateMigration(snapshot as unknown as typeof now, now)).toEqual([])
})
