import { inspect } from 'node:util'

import { expect, test } from 'vitest'

import { readSettings, SETTINGS } from './settings.ts'

const FINE = 'postgres://itabi:made-up@localhost:5432/itabi'

test('each one says whether it is required', () => {
  expect(Object.entries(SETTINGS).map(([name, { required }]) => [name, required])).toEqual([
    ['DATABASE_URL', true],
  ])
})

test.each([FINE, FINE.replace('postgres', 'postgresql'), 'postgres://localhost/itabi'])(
  'takes %s as it is, and nothing else from the environment',
  (DATABASE_URL) => {
    expect(readSettings({ DATABASE_URL, OTHER: 'x' })).toEqual({ DATABASE_URL })
  },
)

test.each([undefined, ''])('does not start without a required one: %j', (DATABASE_URL) => {
  expect(() => readSettings({ DATABASE_URL })).toThrow(
    /^The server does not start: DATABASE_URL is missing$/,
  )
})

test.each([
  'sentinel',
  'https://itabi:sentinel@localhost/itabi',
  'postgres://itabi:sentinel@localhost:99999/itabi',
  'postgres://itabi:sentinel@local host/itabi',
  'postgres://itabi:sentinel@localhost/itabi?sslcert=/not/there/sentinel',
  ' ',
])('names a wrong one and keeps its value to itself: %j', (DATABASE_URL) => {
  let thrown: unknown
  try {
    readSettings({ DATABASE_URL })
  } catch (error) {
    thrown = error
  }
  expect(thrown).toEqual(new Error('The server does not start: DATABASE_URL is wrong'))
  // With its stack, and with whatever hangs on it
  expect(inspect(thrown, { depth: null, showHidden: true })).not.toContain('sentinel')
})

test('names all that are wrong at once, and lets one that is not required be left out', () => {
  const fits = (value: string) => value === 'fine'
  const settings = {
    ONE: { required: true, fits },
    TWO: { required: false, fits },
    THREE: { required: true, fits },
  } as const
  expect(() => readSettings({ ONE: 'sentinel', TWO: 'sentinel' }, settings)).toThrow(
    /^The server does not start: ONE is wrong, TWO is wrong, THREE is missing$/,
  )
  expect(readSettings({ ONE: 'fine', THREE: 'fine' }, settings)).toEqual({
    ONE: 'fine',
    TWO: undefined,
    THREE: 'fine',
  })
})
