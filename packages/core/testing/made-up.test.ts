import { expect, test } from 'vitest'

import { madeUpId } from './made-up.ts'

test('a made-up ID holds all of a plain name', () => {
  expect(madeUpId('snack')).toBe('736e61636b0000000000000000000000')
  expect(madeUpId(' a name of 16 ~~')).toBe('2061206e616d65206f66203136207e7e')
})

test.each([
  // Cut off, the first two would be the same, and so would the two emoji by their first half
  'a name of 16 ... and more',
  'a name of 16 ... or less',
  '🍰',
  '🍎',
  'ñ',
  'a\nb',
  'a\0',
  '',
])('a made-up ID refuses the name %j', (name) => {
  expect(() => madeUpId(name)).toThrow(new RangeError(`no name for a made-up ID: ${name}`))
})
