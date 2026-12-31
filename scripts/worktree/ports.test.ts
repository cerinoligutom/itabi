import { expect, test } from 'vitest'

import { blockOf, pickBlock, settingsFor, write } from './ports.ts'

test('the same name gets the same ports again', () => {
  expect(pickBlock('12-money', new Set())).toBe(pickBlock('12-money', new Set()))
})

test('no two worktrees share a port or a database', () => {
  const taken = new Set<number>()
  const seen = new Set<string>()
  for (let n = 0; n < 89; n++) {
    const block = pickBlock(`issue-${n}`, taken)
    taken.add(block)
    for (const value of Object.values(settingsFor(`issue-${n}`, block))) {
      expect(seen).not.toContain(value)
      seen.add(value)
    }
  }
  expect(() => pickBlock('one-too-many', taken)).toThrow('Remove a worktree first')
})

test('the ports stay clear of 5000 and 7000, which macOS uses itself', () => {
  for (let block = 0; block < 89; block++) {
    const { METRO_PORT } = settingsFor('any', block)
    expect(Number(METRO_PORT)).toBeLessThan(5000)
  }
})

test('a settings file says which block it belongs to', () => {
  expect(blockOf(write(settingsFor('12-money', 7)))).toBe(7)
  expect(blockOf('')).toBeUndefined()
})

test('a name becomes a database name that Postgres takes', () => {
  expect(settingsFor('12-Money & Dates', 0).DATABASE_NAME).toBe('itabi_12_money_dates')
})
