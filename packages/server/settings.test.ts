import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import { inspect } from 'node:util'

import pg from 'pg'
import { expect, onTestFinished, test, vi } from 'vitest'

import { openServer } from './index.ts'
import { readSettings, SETTINGS } from './settings.ts'

const FORM =
  'postgres://<user>:<password>@<host>:<port>/<database>?sslmode=<disable or verify-full>'
const WRONG = `The server does not start: DATABASE_URL is wrong, and has to be ${FORM}`

test('each one says whether it is required', () => {
  expect(Object.entries(SETTINGS).map(([name, { required }]) => [name, required])).toEqual([
    ['DATABASE_URL', true],
  ])
})

const long = 'a'.repeat(63)
test.each([
  ['itabi', 'made-up', 'localhost', 5432, 'itabi', 'disable'],
  ['a.b_c-1', '%20%2F%40%3A%3f%23%25~._-', 'db_1.example-2.org', 1, 'A-b_3', 'verify-full'],
  [long, '%C3%A9', '127.0.0.1', 65_535, long, 'verify-full'],
] as const)(
  'the address of %s with the password %s at %s is taken, and the driver reads just that',
  (user, password, host, port, database, mode) => {
    const DATABASE_URL = `postgres://${user}:${password}@${host}:${port}/${database}?sslmode=${mode}`
    expect(readSettings({ DATABASE_URL, OTHER: 'x' })).toEqual({ DATABASE_URL })
    // Whatever the driver would take if something were missing
    for (const name of ['HOST', 'USER', 'PASSWORD', 'DATABASE']) vi.stubEnv(`PG${name}`, 'other')
    vi.stubEnv('PGPORT', '9')
    vi.stubEnv('PGSSLMODE', mode === 'disable' ? 'verify-full' : 'no-verify')
    onTestFinished(() => void vi.unstubAllEnvs())
    const client = new pg.Client({ connectionString: DATABASE_URL })
    expect(client).toMatchObject({ user, host, port, database })
    expect(client.password).toBe(decodeURIComponent(password))
    // An empty list of options encrypts and checks who answers
    expect(client.ssl).toEqual(mode === 'disable' ? false : {})
  },
)

test.each([undefined, ''])('does not start without a required one: %j', (DATABASE_URL) => {
  expect(() => readSettings({ DATABASE_URL })).toThrow(
    new Error(`The server does not start: DATABASE_URL is missing, as ${FORM}`),
  )
})

// Each is an address that works with one thing changed. “PORT” is one on which something answers, and nobody may ever get there
const GOOD = 'postgres://sentinel:sentinel@127.0.0.1:PORT/sentinel?sslmode=disable'
const changed = (...changes: [string, string][]) =>
  changes.map(([from, to]) => GOOD.replace(from, () => to))
const wrong = [
  'sentinel',
  ' ',
  '/sentinel sentinel',
  ` ${GOOD}`,
  `${GOOD} `,
  `${GOOD}\n`,
  ...changed(
    // How it begins
    ['postgres', 'https'],
    ['postgres', 'postgresql'],
    ['postgres', 'POSTGRES'],
    ['postgres', 'socket'],
    ['postgres://', 'postgres:'],
    ['postgres://', ''],
    // The user and the password
    ['sentinel:sentinel@', ''],
    ['sentinel:sentinel@', 'sentinel@'],
    ['sentinel:sentinel@', 'sentinel:@'],
    ['sentinel:sentinel@', ':sentinel@'],
    ['sentinel:', `${'a'.repeat(64)}:`],
    ['sentinel:', 'senti%6Eel:'],
    [':sentinel', ':senti/nel'],
    [':sentinel', ':senti@nel'],
    [':sentinel', ':senti?nel'],
    [':sentinel', ':senti#nel'],
    [':sentinel', ':senti nel'],
    [':sentinel', ':senti\tnel'],
    [':sentinel', ':sentinél'],
    [':sentinel', ':sentinel%'],
    [':sentinel', ':sentinel%zz'],
    [':sentinel', ':sentinel%ff'],
    [':sentinel', ':sentinel%00'],
    // The host
    ['127.0.0.1', ''],
    ['127.0.0.1', '127.1'],
    ['127.0.0.1', '2130706433'],
    ['127.0.0.1', '0x7f000001'],
    ['127.0.0.1', '127.0.0.256'],
    ['127.0.0.1', '[::1]'],
    ['127.0.0.1', 'local host'],
    ['127.0.0.1', 'localhost.'],
    ['127.0.0.1', 'local..host'],
    ['127.0.0.1', '%2Ftmp'],
    ['127.0.0.1', '127.0.0.1,127.0.0.2'],
    // The port
    [':PORT', ''],
    [':PORT', ':'],
    [':PORT', ':PORTx'],
    [':PORT', ':0PORT'],
    [':PORT', ':0'],
    [':PORT', ':-1'],
    [':PORT', ':65536'],
    [':PORT', ':99999'],
    [':PORT', ':PORT,PORT'],
    // The database
    ['/sentinel?', '?'],
    ['/sentinel?', '/?'],
    ['/sentinel?', `/${'a'.repeat(64)}?`],
    ['/sentinel?', '/sentinel/other?'],
    ['/sentinel?', '/../sentinel?'],
    ['/sentinel?', '/senti%6Eel?'],
    ['/sentinel?', '/sentinel#?'],
    // What stands behind it
    ['?sslmode=disable', ''],
    ['?sslmode=disable', '?'],
    ['=disable', '='],
    ['=disable', '=DISABLE'],
    ['=disable', '=prefer'],
    ['=disable', '=require'],
    ['=disable', '=verify-ca'],
    ['=disable', '=no-verify'],
    ['=disable', '=verify-full&sslmode=disable'],
    ['?sslmode=disable', '?ssl=0'],
    ['?sslmode', '?SSLMODE'],
    ...[
      'port=PORT',
      'port=PORTx',
      'port=99999',
      'host=127.0.0.1',
      'host=/tmp',
      'user=other',
      'password=other',
      'database=other',
      'ssl=no-verify',
      'uselibpqcompat=true',
      'sslrootcert=/not/there/sentinel',
      'options=-c%20search_path%3Dother',
      'replication=database',
      'x',
    ].flatMap((more): [string, string][] => [
      ['disable', `disable&${more}`],
      ['?', `?${more}&`],
    ]),
    ['disable', 'disable&'],
    ['disable', 'disable#'],
  ),
  // The whole place of the database behind the question mark
  GOOD.replace('127.0.0.1:PORT', '').concat('&host=127.0.0.1&port=PORT'),
]

test('a wrong one is named, its value is kept back, and nothing is connected', async () => {
  let arrived = 0
  const listens = createServer((socket) => {
    arrived++
    socket.destroy()
  }).listen(0, '127.0.0.1')
  onTestFinished(() => void listens.close())
  await once(listens, 'listening')
  const at = (address: string) =>
    address.replaceAll('PORT', String((listens.address() as AddressInfo).port))
  const who = async () => undefined
  const start = (address: string) =>
    openServer({ DATABASE_URL: at(address) }, who).then(
      () => 'started',
      (error: unknown) => error,
    )
  for (const address of wrong) {
    const thrown = await start(address)
    expect(thrown, address).toEqual(new Error(WRONG))
    // With its stack, and with whatever hangs on it
    expect(inspect(thrown, { depth: null, showHidden: true })).not.toContain('sentinel')
  }
  // The right one gets there, after all the others. So none of them did
  expect(await start(GOOD)).toEqual(
    expect.objectContaining({ message: expect.stringContaining('its database says') }),
  )
  expect(arrived).toBe(1)
})

test('names all that are wrong at once, and lets one that is not required be left out', () => {
  const fits = (value: string) => value === 'fine'
  const settings = {
    ONE: { required: true, form: 'a', fits },
    TWO: { required: false, form: 'b', fits },
    THREE: { required: true, form: 'c', fits },
  } as const
  expect(() => readSettings({ ONE: 'sentinel', TWO: 'sentinel' }, settings)).toThrow(
    new Error(
      'The server does not start: ONE is wrong, and has to be a. TWO is wrong, and has to be b. THREE is missing, as c',
    ),
  )
  expect(readSettings({ ONE: 'fine', THREE: 'fine' }, settings)).toEqual({
    ONE: 'fine',
    TWO: undefined,
    THREE: 'fine',
  })
})
