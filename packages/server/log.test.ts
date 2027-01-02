import pg from 'pg'
import { expect, test } from 'vitest'

import { codeOf } from './log.ts'

const postgres = (code: string) =>
  Object.assign(new pg.DatabaseError('sentinel', 8, 'error'), { code })
const made = (held: object) => Object.assign(new Error('sentinel'), held)
const fails = (part: string) =>
  Object.defineProperty({}, part, {
    get: () => {
      throw new Error('sentinel')
    },
  })

test.each<[string, unknown, string]>([
  ['one of Postgres', postgres('57P01'), '57P01'],
  ['one of Postgres that Drizzle wraps', made({ cause: postgres('23505') }), '23505'],
  ['one of the system', made({ code: 'ECONNRESET' }), 'ECONNRESET'],
  ['one of the system that is wrapped', made({ cause: made({ code: 'ENOTFOUND' }) }), 'ENOTFOUND'],
  ['five characters that are not from Postgres', made({ code: 'PA55W' }), 'unknown'],
  ['more than a code from Postgres', postgres('57P01 sentinel'), 'unknown'],
  ['a code that nobody knows', made({ code: 'SENTINEL' }), 'unknown'],
  ['a code that is no text', made({ code: { toString: () => '57P01' } }), 'unknown'],
  ['none', made({}), 'unknown'],
  ['a text', 'sentinel', 'unknown'],
  ['nothing', undefined, 'unknown'],
  ['null', null, 'unknown'],
  ['an error while reading the code', fails('code'), 'unknown'],
  ['an error while reading the cause', fails('cause'), 'unknown'],
])('of an error, only a known code gets out: %s', (_, error, code) => {
  expect(codeOf(error)).toBe(code)
})
