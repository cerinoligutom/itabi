import { expect, test } from 'vitest'

import { accepted, versionOf } from './agreement.ts'

const list =
  '# Contributors\n\n- @someone, version 1, 2027-01-05\n- @Else-Where, version 2, 2027-02-01\n'

test('who is on the list may contribute', () => {
  expect(accepted(list, 'someone', 1)).toBe(true)
  expect(accepted(list, 'else-where', 2)).toBe(true)
})

test('who is not on it, or accepted another version, may not', () => {
  expect(accepted(list, 'nobody', 1)).toBe(false)
  expect(accepted(list, 'some', 1)).toBe(false)
  expect(accepted(list, 'someone', 2)).toBe(false)
  expect(accepted(list, '', 1)).toBe(false)
})

test('a sentence that only mentions someone is no agreement', () => {
  expect(accepted('Thanks to @nobody, version 1, 2027-01-05', 'nobody', 1)).toBe(false)
})

test('the bots that keep the repository tidy need none', () => {
  expect(accepted(list, 'renovate[bot]', 1)).toBe(true)
})

test('the agreement has to say its version', () => {
  expect(versionOf('# Contributor agreement, version 3\n')).toBe(3)
  expect(() => versionOf('# Contributor agreement\n')).toThrow('does not say')
})
