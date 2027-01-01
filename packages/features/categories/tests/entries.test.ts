import { describe, expect, test } from 'vitest'

import { checkBook, readEntry, writeEntry } from '../../../core/index.ts'
import type { BookId, EntryId } from '../../../core/index.ts'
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

describe('in a book, categories', () => {
  const book = 'b0'.repeat(16) as BookId
  const other = 'c0'.repeat(16)
  /** The ten entries of the record, with one more text or with one changed */
  const check = (id: string, text: string) => {
    const ten = Object.values(TEN).map((one) => [one.id, one.text] as const)
    const texts = { ...Object.fromEntries(ten), [id]: text }
    const readings = new Map(
      Object.entries(texts).map(([one, held]) => [one as EntryId, readEntry(held, kinds)] as const),
    )
    return checkBook(readings, book, kinds)
  }
  const snack = TEN.snack.id as EntryId

  test('are what the `category` of an expense leads to', () => {
    const { cakes, cash } = TEN
    expect(check(cakes.id, cakes.text).get(snack)).toHaveProperty('entry.body.category', cakes.id)
    // Without the category, or with an account in its place, the expense counts and has none
    for (const text of [cakes.text.replace('"Cakes"', '""'), cash.text]) {
      const reading = check(cakes.id, text).get(snack)
      expect(reading).toMatchObject({ state: 'counts', text: TEN.snack.text })
      expect(reading).toHaveProperty('entry.body.category', undefined)
    }
  })

  test('are what their own `parent` leads to', () => {
    const below = (parent: string) => {
      const text = TEN.cakes.text
        .replace('"Cakes"', `"Cakes","parent":"${parent}"`)
        .replace('"at":1799582640000', '"at":1799582650000')
      return check(other, text).get(other as EntryId)
    }
    expect(below(TEN.cakes.id)).toHaveProperty('entry.body.parent', TEN.cakes.id)
    for (const parent of [TEN.cash.id, book]) {
      expect(below(parent)).toMatchObject({ state: 'counts' })
      expect(below(parent)).toHaveProperty('entry.body.parent', undefined)
    }
    expect(below(TEN.snack.id)).toMatchObject({ state: 'wrong', line: 'later' })
  })

  test.each([
    ['counts', '{"colour":null,"icon":null,"name":"Pies","parent":null}'],
    ['counts', '{"colour":"red","icon":{"name":"pie"}}'],
    ['wrong', '{"for":"income"}'],
    ['wrong', '{"name":null}'],
  ])('are corrected in all but what they are for: %s, %s', (state, set) => {
    const body = `"body":{"of":"${TEN.cakes.id}","set":${set},"was":{}},"by"`
    const text = TEN.fixed.text.replace(/"body":.*,"by"/, body)
    expect(check(other, text).get(other as EntryId)).toMatchObject({ state })
  })
})
