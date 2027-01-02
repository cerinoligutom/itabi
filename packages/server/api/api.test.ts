import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { connect, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import sodium from 'libsodium-wrappers-sumo'
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from 'vitest'

import '../../../scripts/git/by-folder.ts'
import { openList } from '../list/index.ts'
import { testDatabase } from '../testing/database.ts'
import { openApi, type Asker, type Who } from './index.ts'

// Real processes, sockets and requests. None of these tests waits for a time, but a busy computer can need long for them
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

type Database = Awaited<ReturnType<typeof testDatabase>>
const addressOf = ({ pool }: Database) => {
  const { user, password, host, port, database } = pool.options
  return `postgres://${user}:${password as string}@${host}:${port}/${database}?sslmode=disable`
}

/** The server as a process of its own. `wrote` is all that came out of it */
const run = (env: Record<string, string>) => {
  const child = fork(join(import.meta.dirname, '../testing/serve.ts'), { silent: true, env })
  let wrote = ''
  for (const out of [child.stdout!, child.stderr!])
    out.setEncoding('utf8').on('data', (text: string) => (wrote += text))
  // “close” comes once everything it wrote has arrived
  const closed = once(child, 'close')
  const stop = async () => {
    child.kill('SIGKILL')
    await closed
  }
  return { child, closed, stop, wrote: () => wrote }
}
const start = async (database: Database) => {
  const ran = run({ DATABASE_URL: addressOf(database) })
  const started = once(ran.child, 'message')
  await Promise.race([started, ran.closed])
  expect(ran.child.exitCode, ran.wrote()).toBeNull()
  const [{ port }] = (await started) as [AddressInfo]
  return { ...ran, port }
}

let database: Database
let server: Awaited<ReturnType<typeof start>>
beforeAll(async () => {
  database = await testDatabase()
  server = await start(database)
})
afterAll(async () => {
  await server?.stop()
  await database?.close()
})

const id = () => randomBytes(16).toString('hex')
const START = '0'.repeat(64)
/** What a device sends, as it stands in the request */
const device = (book: string) => {
  const own = { book, device: id(), series: id(), key: id() }
  let number = 0
  return (size = 528) => ({
    label: { ...own, id: id(), number: ++number },
    form: 1,
    nonce: randomBytes(24).toString('base64'),
    locked: randomBytes(size).toString('base64'),
    note: { sender: own.device, place: 0, print: START, signature: 'ab'.repeat(64) },
  })
}
type Sent = ReturnType<ReturnType<typeof device>>
const some = (count: number, next: () => Sent) => Array.from({ length: count }, () => next())
const from1 = (count: number) => Array.from({ length: count }, (_, i) => i + 1)
/** Worked out here from the line in decision 0001, section 6 */
const printsOf = (sent: Sent[]) => {
  const prints: string[] = []
  for (const { label: l } of sent) {
    const all = [prints.at(-1) ?? START, l.book, l.id, l.device, l.series, l.number]
    prints.push(sodium.crypto_generichash(32, `itabi list 1 ${all.join(' ')}`, null, 'hex'))
  }
  return prints
}
const placed = (sent: Sent[]) =>
  sent.map((entry, i) => ({ ...entry, place: i + 1, print: printsOf(sent)[i] }))

const owns = (...books: string[]): Asker => ({ reads: books, adds: books })
const path = (book: string, rest = 'entries') => `/api/books/${book}/${rest}`
type Asks = { as?: unknown; post?: unknown; port?: number; method?: string }
/** As JSON, unless it is text already */
const text = (held: unknown) => (typeof held === 'string' ? held : JSON.stringify(held))
const ask = async (to: string, { as, post, port = server.port, method }: Asks = {}) => {
  const answer = await fetch(`http://127.0.0.1:${port}${to}`, {
    method: method ?? (post === undefined ? 'GET' : 'POST'),
    headers: as === undefined ? {} : { authorization: text(as) },
    body: post === undefined ? null : text(post),
  })
  expect(answer.headers.get('cache-control')).toBe('no-store')
  return { status: answer.status, ...((await answer.json()) as object) } as Record<string, unknown>
}
const add = (book: string, post: unknown, port = server.port) =>
  ask(path(book), { as: owns(book), post, port })
/** All that the list of a book holds */
const all = async (book: string, port = server.port) => {
  const read: unknown[] = []
  for (;;) {
    const page = await ask(path(book, `entries?after=${read.length}`), { as: owns(book), port })
    const entries = page.entries as unknown[]
    expect(entries.length).toBeLessThanOrEqual(50)
    read.push(...entries)
    if (entries.length < 50) return read
  }
}

/** A request on a socket of its own, written by hand */
const socketTo = async (port: number) => {
  const socket = connect(port, '127.0.0.1')
  onTestFinished(() => void socket.destroy())
  // The other end may close while this one still writes
  socket.on('error', () => {})
  await once(socket, 'connect')
  return socket
}
const head = (book: string, framing: string) =>
  `POST ${path(book)} HTTP/1.1\r\nhost: localhost\r\nauthorization: ${text(owns(book))}\r\n${framing}\r\n\r\n`
const chunk = (part: Buffer) =>
  Buffer.concat([Buffer.from(`${part.length.toString(16)}\r\n`), part, Buffer.from('\r\n')])
/** The same without a process or a socket around it */
const post = (book: string, headers: Record<string, string>, body: unknown) =>
  new Request(`http://localhost${path(book)}`, {
    method: 'POST',
    headers,
    body,
    duplex: 'half',
  } as RequestInit)
const until = async (ready: () => Promise<boolean>) => {
  while (!(await ready())) await wait(5)
}

/** Holds the list of a book, so that whoever adds to it waits just before it writes */
const hold = async (book: string, { pool } = database) => {
  const client = await pool.connect()
  let held = true
  const letGo = async () => {
    if (!held) return
    held = false
    await client.query('commit')
    client.release()
  }
  onTestFinished(letGo)
  await client.query('begin')
  await client.query('select from books where id = $1 for update', [book])
  const { rows } = await client.query('select pg_backend_pid() as pid')
  // Asked from another connection. Within one transaction, Postgres shows the same connections each time
  const waiting = async () => {
    const found = await pool.query(
      'select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))',
      [rows[0].pid],
    )
    return found.rows.map(({ pid }) => pid as number)
  }
  return { letGo, waiting }
}

describe('adding and reading', () => {
  test('gives back what was sent, in order, from any place, in pages of 50, with its fingerprint', async () => {
    const book = id()
    const sent: Sent[] = some(120, device(book))
    Object.assign(sent[7]!, { note: null })
    expect(await add(book, sent.slice(0, 50))).toEqual({ status: 200, places: from1(50) })
    await add(book, sent.slice(50, 100))
    await add(book, sent.slice(100))
    expect(await all(book)).toEqual(placed(sent))
    const as = owns(book)
    expect(await ask(path(book, 'entries?after=37'), { as })).toEqual({
      status: 200,
      entries: placed(sent).slice(37, 87),
    })
    expect(await ask(path(book, 'entries?after=120'), { as })).toEqual({ status: 200, entries: [] })
    const prints = [START, ...printsOf(sent), null]
    for (const place of [0, 1, 50, 51, 119, 120, 121])
      expect(await ask(path(book, `print?place=${place}`), { as })).toEqual({
        status: 200,
        print: prints[place],
      })
  })

  test('50 entries of 256 KiB, with every part as long as it can be, fit into one request and into one page', async () => {
    const book = id()
    const next = device(book)
    // The device has written so much that its numbers are about to run out
    await add(book, [next()])
    const last = 9_007_199_254_740_941
    await database.pool.query('update entries set number = $1 where book = $2', [last, book])
    const sent = some(50, () => next(262_144))
    for (const [i, { label, note }] of sent.entries()) {
      label.number = last + i + 1
      note.place = 9_007_199_254_740_991
    }
    expect(sent[49]!.label.number).toBe(9_007_199_254_740_991)
    // No honest request is larger, and this one leaves 21,773 bytes of the limit
    expect(JSON.stringify(sent)).toHaveLength(17_528_624 - 21_773)
    expect(await add(book, sent)).toEqual({ status: 200, places: from1(51).slice(1) })
    const read = (await ask(path(book, 'entries?after=1'), { as: owns(book) })).entries as Sent[]
    // Not by “toEqual”, which would print 17 MB if it failed
    expect(read.every(({ locked }, i) => locked === sent[i]!.locked)).toBe(true)
    expect(read).toHaveLength(50)
  })
})

test.each([1, 70_000])('a body that comes in pieces of %i is the same', async (length) => {
  const book = id()
  const next = device(book)
  const sent = some(3, () => next(100_000))
  const body = Buffer.from(JSON.stringify(sent))
  let at = 0
  const pull = (to: ReadableStreamDefaultController) => {
    if (at >= body.length) to.close()
    else to.enqueue(new Uint8Array(body.subarray(at, (at += length))))
  }
  const api = openApi(async () => owns(book))(await openList(database.pool))
  const answer = await api(post(book, {}, new ReadableStream({ pull })))
  expect(await answer.json()).toEqual({ places: [1, 2, 3] })
  expect(await all(book)).toEqual(placed(sent))
})

describe('who is asking', () => {
  const ways = ['entries?after=0', 'print?place=0', 'entries']
  const each = async (book: string, as: unknown) =>
    Promise.all(
      ways.map((way) =>
        ask(path(book, way), {
          as,
          ...(way === 'entries' && { post: [device(book)()] }),
        }),
      ),
    )

  test('there is no API without the part that says so', () => {
    for (const none of [undefined, null, true, {}])
      expect(() => openApi(none as unknown as Who)).toThrow('needs the part that says who')
  })

  test.each<[string, unknown, string, number]>([
    ['nobody', undefined, 'who', 401],
    ['the part throws', 'throw sentinel', 'failed', 500],
    ['null', null, 'failed', 500],
    ['true', true, 'failed', 500],
    ['an empty answer', {}, 'failed', 500],
    ['every book at once', { reads: '*', adds: '*' }, 'failed', 500],
    ['no list of what may be added to', { reads: ['BOOK'] }, 'failed', 500],
    ['something more', { reads: ['BOOK'], adds: ['BOOK'], admin: true }, 'failed', 500],
    ['one that is no book', { reads: ['BOOK', ''], adds: ['BOOK'] }, 'failed', 500],
    ['somebody without a book', { reads: [], adds: [] }, 'unknown', 404],
    ['somebody with another book', owns(id()), 'unknown', 404],
    ['somebody who may add and not read', { reads: [], adds: ['BOOK'] }, 'unknown', 404],
  ])(
    '%s: nobody gets in, and a book that is there looks like none',
    async (_, as, code, status) => {
      const [there, none] = [id(), id()]
      await add(there, [device(there)()])
      for (const book of [there, none]) {
        const says = as === undefined ? as : text(as).replaceAll('BOOK', book)
        expect(await each(book, says)).toEqual(Array(3).fill({ status, code }))
      }
      expect(await all(there)).toHaveLength(1)
      expect((await database.pool.query('select from books where id = $1', [none])).rowCount).toBe(
        0,
      )
    },
  )

  test('somebody who may only read does not add', async () => {
    const book = id()
    await add(book, [device(book)()])
    const [read, print, added] = await each(book, { reads: [book], adds: [] })
    expect([read!.status, print!.status]).toEqual([200, 200])
    expect(added).toEqual({ status: 403, code: 'role' })
    expect(await all(book)).toHaveLength(1)
  })

  test('is asked first, hears nothing of the book, and nothing of the body is read for somebody else', async () => {
    const list = await openList(database.pool)
    const heard: unknown[] = []
    const read = vi.fn()
    const book = id()
    for (const says of [undefined, owns(id()), { reads: [book], adds: [] }]) {
      const api = openApi(async (asks) => (heard.push(asks), says))(list)
      const body = new ReadableStream({ pull: read }, { highWaterMark: 0 })
      const answer = await api(post(book, { cookie: 'made-up' }, body))
      expect(answer.ok).toBe(false)
    }
    expect(read).not.toHaveBeenCalled()
    expect(heard).toHaveLength(3)
    for (const asks of heard) {
      expect(asks).toEqual({ method: 'POST', headers: expect.any(Headers) })
      expect([...(asks as { headers: Headers }).headers]).toEqual([['cookie', 'made-up']])
    }
  })
})

describe('a request that arrives twice or is cut off', () => {
  test('twice, one after the other and eight at the same moment, it counts once', async () => {
    const book = id()
    const sent = some(20, device(book))
    const answers = await Promise.all(Array.from({ length: 8 }, () => add(book, sent)))
    answers.push(await add(book, sent))
    expect(answers).toEqual(Array(9).fill({ status: 200, places: from1(20) }))
    expect(await all(book)).toEqual(placed(sent))
  })

  const cuts = [0, 1, 0.5, -1].flatMap((at) => [[at, 'length'] as const, [at, 'chunked'] as const])
  test.each(cuts)('cut off at %s of its body (%s), it adds nothing', async (at, framing) => {
    const book = id()
    const sent = some(50, device(book))
    const body = Buffer.from(JSON.stringify(sent))
    const length = at < 0 ? body.length + at : at < 1 ? Math.floor(body.length * at) : at
    const part = body.subarray(0, length)
    const socket = await socketTo(server.port)
    if (framing === 'length') {
      socket.write(head(book, `content-length: ${body.length}`))
      socket.write(part)
    } else {
      socket.write(head(book, 'transfer-encoding: chunked'))
      if (length) socket.write(chunk(part))
    }
    // This end says that no more will come, and the server closes too once it has dealt with that
    socket.end().resume()
    await once(socket, 'close')
    expect(await all(book)).toEqual([])
    expect(await add(book, sent)).toEqual({ status: 200, places: from1(50) })
    expect(await all(book)).toEqual(placed(sent))
  })

  test('the whole list, and only the end of the request is missing: it adds nothing', async () => {
    const book = id()
    const sent = some(3, device(book))
    const socket = await socketTo(server.port)
    socket.write(head(book, 'transfer-encoding: chunked'))
    socket.write(chunk(Buffer.from(JSON.stringify(sent))))
    socket.end().resume()
    await once(socket, 'close')
    expect(await all(book)).toEqual([])
    expect(await add(book, sent)).toEqual({ status: 200, places: from1(3) })
  })

  const sendAndHold = async (port: number) => {
    const book = id()
    const next = device(book)
    const before = some(2, next)
    await add(book, before, port)
    const sent = some(5, next)
    const { letGo, waiting } = await hold(book)
    const socket = await socketTo(port)
    const body = JSON.stringify(sent)
    socket.write(head(book, `content-length: ${Buffer.byteLength(body)}`) + body)
    await until(async () => (await waiting()).length > 0)
    const held = [...before, ...sent]
    const again = async () => {
      expect(await add(book, sent)).toEqual({ status: 200, places: [3, 4, 5, 6, 7] })
      expect(await all(book)).toEqual(placed(held))
    }
    return { book, held, socket, letGo, again }
  }

  test('the phone is gone before the answer: it is added once, and sent again it gets the same places', async () => {
    const { book, held, socket, letGo, again } = await sendAndHold(server.port)
    socket.destroy()
    await letGo()
    await until(async () => (await all(book)).length > 2)
    expect(await all(book)).toEqual(placed(held))
    await again()
  })

  test('the server is gone halfway: another one goes on without a double and without a gap', async () => {
    const one = await start(database)
    onTestFinished(one.stop)
    const { letGo, again } = await sendAndHold(one.port)
    await one.stop()
    await letGo()
    await again()
  })
})

describe('a request that is too large', () => {
  const LIMIT = 17_528_624
  /** A list with one good entry, and spaces behind it up to that size */
  const filled = (book: string, size: number) => JSON.stringify([device(book)()]).padEnd(size)

  test('the last byte that fits, and one more', async () => {
    const book = id()
    expect(await add(book, filled(book, LIMIT))).toEqual({
      status: 200,
      places: [1],
    })
    const more = id()
    expect(await add(more, filled(more, LIMIT + 1))).toEqual({
      status: 413,
      code: 'large',
    })
    expect(await all(more)).toEqual([])
  })

  test('without a word about its size, it is answered while it still comes in', async () => {
    const book = id()
    const socket = await socketTo(server.port)
    socket.write(head(book, 'transfer-encoding: chunked'))
    // This never says that it has ended
    socket.write(chunk(Buffer.from(filled(book, LIMIT + 1))))
    let answer = ''
    socket.setEncoding('utf8').on('data', (part: string) => (answer += part))
    await once(socket, 'close')
    expect(answer).toMatch(/^HTTP\/1\.1 413 [^]*\r\n\{"code":"large"\}\r\n/)
    expect(await all(book)).toEqual([])
  })

  test.each(['5', '99999999999', 'sentinel'])(
    'what the header says counts for nothing: %s',
    async (length) => {
      const api = openApi(async () => owns(book))(await openList(database.pool))
      const book = id()
      const send = async (body: unknown) => {
        const answer = await api(post(book, { 'content-length': length }, body))
        return answer.json()
      }
      expect(await send(filled(book, 2000))).toEqual({ places: [1] })
      // It never ends, so only whoever counts gives an answer
      const piece = new Uint8Array(1024 * 1024).fill(32)
      let pieces = 0
      const pull = (to: ReadableStreamDefaultController) => (pieces++, to.enqueue(piece))
      const cancel = vi.fn()
      expect(await send(new ReadableStream({ pull, cancel }, { highWaterMark: 0 }))).toEqual({
        code: 'large',
      })
      expect(pieces).toBe(17)
      // Some hosts close the connection with the body, and then nobody hears the answer
      expect(cancel).not.toHaveBeenCalled()
    },
  )
})

describe('what is refused is a code, and changes nothing', () => {
  // With a letter in it for sure, because one of the cases writes it in capitals
  const book = `a${id().slice(1)}`
  const next = device(book)
  const good = next()
  const cases: [string, unknown, string, number][] = [
    ['nothing', '', 'batch', 400],
    ['no JSON', 'sentinel', 'batch', 400],
    ['half of it', JSON.stringify([good]).slice(0, -1), 'batch', 400],
    ['brackets without end', '['.repeat(1_000_000), 'batch', 400],
    ['null', 'null', 'batch', 400],
    ['an empty list', [], 'batch', 400],
    ['no list', { length: 1, 0: good }, 'batch', 400],
    ['51', some(51, device(book)), 'batch', 400],
    [
      'an entry with thousands of parts',
      [{ ...good, ...Object.fromEntries(from1(3000).map((part) => [part, 0])) }],
      'batch',
      400,
    ],
    ['a million', `[${'0,'.repeat(1_000_000)}0]`, 'batch', 400],
    ...[null, 1, 'text', [], {}].map((one): (typeof cases)[number] => [
      `${JSON.stringify(one)} for an entry`,
      [one],
      'label',
      400,
    ]),
    ['something more beside it', [{ ...good, text: 'readable' }], 'label', 400],
    ['an entry of another book', [device(id())()], 'label', 400],
    ...['!', `${good.locked}=`, ` ${good.locked}`, `${good.locked}\n`, 'QQ', 'QR==', '-_==', 5].map(
      (locked): (typeof cases)[number] => [
        `bytes that are not base64 to the letter: ${JSON.stringify(locked).slice(-8)}`,
        [{ ...good, locked }],
        'label',
        400,
      ],
    ),
    ['one byte over 256 KiB', [{ ...good, locked: 'A'.repeat(349_527) + '=' }], 'large', 413],
    ['a gap', [next()], 'differs', 409],
  ]
  // The largest that fits is 262,144 bytes. 349,528 characters with one “=” are 262,145
  test.each(cases)('%s', async (_, post, code, status) => {
    expect(await add(book, post)).toEqual({ status, code })
    expect((await database.pool.query('select from books where id = $1', [book])).rowCount).toBe(0)
  })

  test.each([
    '',
    '?after=',
    '?after=-1',
    '?after=-0',
    '?after=1.5',
    '?after=1e3',
    '?after=01',
    '?after=%201',
  ])('reading on from “%s”', async (query) => {
    const as = owns(book)
    const refused = { status: 400, code: 'place' }
    expect(await ask(path(book, `entries${query}`), { as })).toEqual(refused)
    const other = query.replace('after', 'place')
    expect(await ask(path(book, `print${other}`), { as })).toEqual(refused)
  })
  test.each(['?after=0&after=1', '?after=NaN', '?after=Infinity', '?after=9007199254740992'])(
    'and from “%s”',
    async (query) =>
      expect(await ask(path(book, `entries${query}`), { as: owns(book) })).toEqual({
        status: 400,
        code: 'place',
      }),
  )

  test.each([
    ['GET', '/'],
    ['GET', '/api/books'],
    ['GET', `/api/books/${book}`],
    ['GET', `/api/books/${book.toUpperCase()}/entries?after=0`],
    ['GET', `/api/books/${book}/entries/?after=0`],
    ['GET', `/x/api/books/${book}/entries?after=0`],
    ['DELETE', path(book)],
    ['PUT', path(book)],
    ['POST', path(book, 'print')],
  ])('there is nothing at %s %s', async (method, to) => {
    expect(await ask(to, { as: owns(book), method })).toEqual({ status: 404, code: 'unknown' })
  })
})

describe('what the server writes', () => {
  /** Ends every connection to the database but those of the test */
  const end = async (own: Database) => {
    const mine = 'select pg_terminate_backend(pid) from pg_stat_activity'
    await own.pool.query(`${mine} where datname = current_database() and pid <> pg_backend_pid()`)
  }
  /** Each line by itself. Anything that is not one of ours fails here, such as a warning of Node */
  const lines = (wrote: string) =>
    wrote
      .split('\n')
      .slice(0, -1)
      .map((one) => JSON.parse(one) as object)
  /** Which one it is depends on when the server notices. Drizzle then tries to take the transaction back, and that error has no code */
  const BROKEN = expect.stringMatching(/^(57P01|ECONNRESET|EPIPE|unknown)$/) as string

  test('only what failed and a known code, however a request fails, and no answer says more', async () => {
    const own = await testDatabase()
    const { port, stop, wrote } = await start(own)
    onTestFinished(async () => {
      await stop()
      await own.close()
    })
    const book = id()
    const next = device(book)
    const answers: unknown[] = []
    const expected: object[] = []
    const failing = async (
      failed: string,
      code: string,
      to: string,
      asks: Asks,
      meanwhile = async () => {},
    ) => {
      const asked = ask(to, { as: owns(book), port, ...asks })
      await meanwhile()
      answers.push(await asked)
      expected.push({ failed, code })
      // It comes by another way than the answer, so it can be a little later
      await until(async () => lines(wrote()).length >= expected.length)
      expect(lines(wrote())).toEqual(expected)
    }
    expect(await add(book, [next()], port)).toEqual({ status: 200, places: [1] })

    // Ordinary mistakes are no failure of the server, so it writes nothing
    const mistakes: [string, Asks, string][] = [
      [path(book), { post: 'sentinel' }, 'batch'],
      [path(book), { post: [{ ...next(), locked: 'sentinel!' }] }, 'label'],
      [path(book), { post: [device(book)(), 'sentinel'] }, 'label'],
      [path(book, 'entries?after=sentinel'), {}, 'place'],
      ['/sentinel', {}, 'unknown'],
      [path(book), { as: undefined }, 'who'],
    ]
    for (const [to, asks, code] of mistakes)
      expect(await ask(to, { as: owns(book), port, ...asks })).toEqual({
        status: expect.any(Number),
        code,
      })
    const socket = await socketTo(port)
    socket.write(head(book, 'content-length: 1000') + '[{"locked":"sentinel')
    socket.end().resume()
    await once(socket, 'close')
    expect(wrote()).toBe('')

    // Whoever says who is asking, with an error that holds something, also as its code
    await failing('who', 'unknown', path(book), { as: 'throw sentinel' })
    await failing('who', 'unknown', path(book), { as: 'throw PA55W' })
    await failing('who', 'ECONNREFUSED', path(book), { as: 'throw ECONNREFUSED' })
    await failing('who', 'unknown', path(book), { as: { reads: ['sentinel'], adds: [] } })

    // Postgres itself quotes the whole row here
    await own.pool.query('alter table entries add constraint few check (place < 2) not valid')
    await failing('add', '23514', path(book), { post: [device(book)()] })
    // And Drizzle the statement, with all that was sent
    await own.pool.query('alter table entries rename to away')
    await failing('add', '42P01', path(book), { post: [next()] })
    await failing('read', '42P01', path(book, 'entries?after=0'), {})
    await failing('print', '42P01', path(book, 'print?place=1'), {})
    await own.pool.query('alter table away rename to entries')
    await own.pool.query('alter table entries drop constraint few')

    // The connection breaks while the server waits for an answer
    const { letGo, waiting } = await hold(book, own)
    await failing('add', BROKEN, path(book), { post: [device(book)()] }, async () => {
      await until(async () => (await waiting()).length > 0)
      await own.pool.query('select pg_terminate_backend($1)', await waiting())
    })
    await letGo()

    for (const answer of answers) expect(answer).toEqual({ status: 500, code: 'failed' })
    // It goes on, and nothing of all that was added
    expect(await all(book, port)).toHaveLength(1)
  })

  test('connections that break while nobody uses them do not stop it', async () => {
    const own = await testDatabase()
    const { child, port, stop, wrote } = await start(own)
    onTestFinished(async () => {
      await stop()
      await own.close()
    })
    const book = id()
    const next = device(book)
    const sent = some(8, next)
    // Several at a time, so that the pool has several
    await Promise.all(sent.map(() => add(book, sent, port)))
    await end(own)
    await until(async () => wrote().includes('idle'))
    // By now it may be answering on a connection that is about to break, which is a failure like any other
    const last = next()
    await until(async () => (await add(book, [last], port)).status === 200)
    expect(child.exitCode).toBeNull()
    expect(await all(book, port)).toHaveLength(9)
    for (const one of lines(wrote()))
      expect(one).toEqual({ failed: expect.stringMatching(/^(idle|add)$/), code: BROKEN })
  })

  const FORM =
    'postgres://<user>:<password>@<host>:<port>/<database>?sslmode=<disable or verify-full>'
  test.each([
    ['without its setting', {}, `DATABASE_URL is missing, as ${FORM}`],
    [
      'with a wrong one',
      { DATABASE_URL: 'sentinel' },
      `DATABASE_URL is wrong, and has to be ${FORM}`,
    ],
    [
      'without its database',
      { DATABASE_URL: 'postgres://sentinel:sentinel@127.0.0.1:1/sentinel?sslmode=disable' },
      'its database says ECONNREFUSED',
    ],
  ])('%s it does not start, and says only why', async (_, env, why) => {
    const { child, closed, wrote } = run(env as Record<string, string>)
    await closed
    expect(child.exitCode).toBe(1)
    expect(wrote()).toContain(`Error: The server does not start: ${why}\n`)
    expect(wrote()).not.toMatch(/sentinel|127\.0\.0\.1/)
  })

  test('with a wrong password it does not start either, and keeps that to itself', async () => {
    const DATABASE_URL = addressOf(database).replace(/:[0-9a-f]+@/, ':sentinel@')
    const { child, closed, wrote } = run({ DATABASE_URL })
    await closed
    expect(child.exitCode).toBe(1)
    expect(wrote()).toContain('The server does not start: its database says 28P01\n')
    expect(wrote()).not.toMatch(/sentinel|127\.0\.0\.1/)
  })

  test('asked to encrypt, it does not go on without, if its database cannot', async () => {
    const DATABASE_URL = addressOf(database).replace('=disable', '=verify-full')
    const { child, closed, wrote } = run({ DATABASE_URL })
    await closed
    expect(child.exitCode).toBe(1)
    expect(wrote()).toContain('The server does not start: its database says unknown\n')
  })
})

test('two servers that start at the same moment on an empty database both do', async () => {
  const own = await testDatabase()
  onTestFinished(own.close)
  const two = await Promise.all([start(own), start(own)])
  const book = id()
  const next = device(book)
  for (const [i, { port }] of two.entries())
    expect(await add(book, [next()], port)).toEqual({ status: 200, places: [i + 1] })
  await Promise.all(two.map(({ stop }) => stop()))
})
