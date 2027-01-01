import { describe, expect, test } from 'vitest'

import { readEntry, writeEntry } from '../../../core/index.ts'
import { TEN } from '../../../core/testing/ten.ts'
import { kinds } from '../entries.ts'

const cakes = (from: string, to: string) => {
  const text = TEN.cakes.text.replace(from, to)
  expect(text).not.toBe(TEN.cakes.text)
  return readEntry(text, kinds)
}

describe('the kinds of categories', () => {
  test.each(Object.entries(TEN))('with them, %s is right, letter for letter', (_, { text }) => {
    const reading = readEntry(text, kinds)
    expect(reading).toMatchObject({ text, state: 'right' })
    if (reading.state === 'right') expect(writeEntry(reading.entry, kinds)).toBe(text)
  })

  test('hold what the record says', () => {
    expect(readEntry(TEN.cakes.text, kinds)).toHaveProperty('entry.body', {
      ...{ colour: 'orange', for: 'spending', icon: { emoji: '🍰' }, name: 'Cakes' },
    })
    const parent = `"parent":"${TEN.cash.id}"`
    expect(cakes('"Cakes"', `"Cakes",${parent}`)).toHaveProperty('entry.body.parent', TEN.cash.id)
  })

  test.each([
    ['without a colour', '"colour":"orange",', ''],
    ['with a colour that is not known', 'orange', 'infrared'],
    ['without an icon', '"icon":{"emoji":"🍰"},', ''],
    ['with an icon from the set', '"emoji":"🍰"', '"name":"cake"'],
    ['with both, which shows none', '"emoji":"🍰"', '"emoji":"🍰","name":"cake"'],
    ['with an icon of a kind that is not known', '"emoji":"🍰"', '"image":"x"'],
    ['with the longest name', '"Cakes"', `"${'🍰'.repeat(100)}"`],
    ['with the longest colour', 'orange', '🍰'.repeat(50)],
    ['with the longest emoji', '🍰', '🍰'.repeat(50)],
    ['for something that is not known', 'spending', 'saving'],
    [
      'that names its words in `must`',
      '"written"',
      '"must":["categories/category.for=income"],"written"',
    ],
  ])('take one %s', (_, from, to) => {
    expect(cakes(from, to).state).toBe('right')
  })

  test.each([
    ['part', '"for":"spending",', ''],
    ['part', ',"name":"Cakes"', ''],
    ['part', '"Cakes"', '"Cakes","parent":"top"'],
    ['part', '{"emoji":"🍰"}', '"🍰"'],
    ['name', '"Cakes"', '""'],
    ['name', '"Cakes"', `"${'a'.repeat(201)}"`],
    ['name', 'orange', 'a'.repeat(101)],
    ['name', '🍰', ''],
    // Each cake is two characters, as in .length
    ['name', '"Cakes"', `"${'🍰'.repeat(100)}a"`],
    ['name', 'orange', `${'🍰'.repeat(50)}a`],
    ['name', '🍰', `${'🍰'.repeat(50)}a`],
    ['name', '"emoji":"🍰"', `"name":"${'🍰'.repeat(50)}a"`],
  ])('refuse, by the line “%s”, %s turned into %s', (line, from, to) => {
    expect(cakes(from, to)).toMatchObject({ state: 'wrong', line })
  })
})
