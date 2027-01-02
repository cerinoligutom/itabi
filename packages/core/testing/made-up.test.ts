import { expect, test } from 'vitest'

import { madeUpId } from './made-up.ts'

test('a made-up ID tells all names apart, or refuses one that is too long for that', () => {
  expect(madeUpId('snack')).toBe('736e61636b0000000000000000000000')
  expect(madeUpId('a name of 16 ...')).toBe('61206e616d65206f66203136202e2e2e')
  // Cut off, these two would be the same
  for (const name of ['a name of 16 ... and more', 'a name of 16 ... or less']) {
    expect(() => madeUpId(name)).toThrow(`too long for a made-up ID: ${name}`)
  }
})
