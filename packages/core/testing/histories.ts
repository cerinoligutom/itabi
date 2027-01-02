import * as fc from 'fast-check'

import type { EntryId } from '../id.ts'
import { madeUpId, madeUpText } from './made-up.ts'

const id = (name: string) => madeUpId(name) as EntryId
const WHAT = ['category', 'category', 'log', 'log', 'log', 'move', 'count', 'nest', 'nest'] as const
const MORE = [
  'sort',
  'redate',
  'currency',
  'main',
  'remove',
  'remove',
  'putback',
  'answer',
] as const

/**
 * For tests. Made-up books as texts by their IDs: accounts in two currencies, categories in each other, and all that
 * can be corrected, taken out or put back. What gets `category` as its kind is up to the test, because the core
 * cannot know it. Most of what is named is of the right kind, and always earlier.
 */
export const histories = (category: string): fc.Arbitrary<[EntryId, string][]> => {
  // Without a bias, because small numbers would all pick the same few entries
  const number = fc.noBias(fc.nat({ max: 999 }))
  const step = fc.tuple(
    fc.constantFrom(...WHAT, ...MORE),
    number,
    number,
    fc.noBias(fc.nat({ max: 9 })),
  )
  return fc.array(step, { minLength: 50, maxLength: 80 }).map((steps) => {
    const texts: [EntryId, string][] = []
    const made: Record<string, EntryId[]> = {}
    const write = (group: string, kind: string, body: unknown, more: object = {}) => {
      const at = texts.length
      const name = id(`${at} ${group}`)
      // Three devices, whose numbers have gaps, a few hours apart
      const by = madeUpId(`phone ${at % 3}`)
      const place = { at: 1_799_582_400_000 + at * 9_000_000, number: at + 1, offset: 480, tick: 0 }
      // One of the clocks is half an hour behind
      const clock = place.at - (at % 3 ? 0 : 1_800_000)
      const written = { ...place, clock, zone: 'Made/Up' }
      texts.push([name, madeUpText(kind, body, 0, { by, written, ...more })])
      ;(made[group] ??= []).push(name)
    }
    /** One of those there are so far, rather a late one, and now and then something else altogether */
    const pick = (group: string, seed: number): EntryId => {
      const own = made[group] ?? []
      const some = seed > 950 || !own.length ? texts.map(([one]) => one) : own
      return some.at(-1 - (seed % (seed % 2 ? some.length : Math.min(some.length, 3))))!
    }
    const money = (account: EntryId, minor: number) => {
      const currency = made.currency![account === made.account![2] ? 1 : 0]!
      return { currency, minor }
    }

    write('currency', 'currency', { code: 'PHP', decimals: 2, symbol: '₱' })
    write('currency', 'currency', { code: 'JPY', decimals: 0, symbol: '¥' })
    for (const [name, at] of [
      ['Cash', 0],
      ['Bank', 0],
      ['Coins', 1],
    ] as const) {
      const balance = { currency: made.currency![at]!, minor: 900 }
      write('account', 'account', { balance, name, type: at ? 'other' : 'hand' })
    }
    for (const [what, one, other, small] of steps) {
      const day = `2027-01-${String(10 + small).padStart(2, '0')}`
      const account = pick('account', other)
      // Only an app that knows the kind can read these
      const must = one % 8 ? {} : { must: [category] }
      const correct = (of: EntryId, set: object) =>
        write('correct', 'correct', { of, set, was: {} }, must)
      if (what === 'category') {
        const words = [...Array<string>(6).fill('spending'), 'income', 'saving', 'giving']
        // Half of them go into the last one, so that some rows get as deep as they can
        const last = small > 4 ? made.category?.at(-1) : undefined
        const parent = small > 1 ? { parent: last ?? pick('category', one) } : {}
        write(what, category, { for: words[other % 9], name: `Group ${one}`, ...parent })
      } else if (what === 'log') {
        const sort = small ? { category: pick('category', one) } : {}
        const body = { account, amount: money(account, one), day, ...sort }
        write(what, other % 4 ? 'expense' : 'income', body, must)
      } else if (what === 'move') {
        const fee = { amount: money(account, small), category: pick('category', one) }
        const to = pick('account', other + 1)
        write('log', 'transfer', { amount: money(account, one), day, fee, from: account, to })
      } else if (what === 'count') {
        const named = { account, before: small % 2 ? pick('count', one) : account }
        const knew = [pick('log', one)]
        write(what, what, { ...named, amount: money(account, one), gap: 'everyday', knew })
      } else if (what === 'nest')
        correct(pick('category', one), { parent: small ? pick('category', other) : null })
      else if (what === 'sort') correct(pick('log', one), { category: pick('category', other) })
      else if (what === 'redate') correct(pick('log', one), { day, name: `Name ${small}` })
      else if (what === 'currency')
        correct(pick('log', one), { amount: { currency: pick('currency', other), minor: one } })
      else if (what === 'main')
        correct(id('book'), { main: small ? pick('currency', other) : null })
      else if (what === 'remove') {
        const groups = ['category', 'category', 'log', 'correct', 'account', 'currency', 'remove']
        const of = pick(groups[small % 7]!, one)
        write(what, what, { of, saw: [of] })
        ;(made.gone ??= []).push(of)
      } else if (what === 'putback') write(what, what, { of: pick('gone', one) })
      else {
        const about = [pick('log', one), pick('count', other)].toSorted()
        write(what, what, { about, day: pick('log', one), says: small % 2 ? 'before' : 'after' })
      }
    }
    return texts
  })
}

/** For tests. Such a book twice: in its order, and in another one in which it can arrive */
export const arrivals = (
  category: string,
): fc.Arbitrary<[[EntryId, string][], [EntryId, string][]]> =>
  histories(category).chain((texts) =>
    fc.tuple(fc.constant(texts), fc.shuffledSubarray(texts, { minLength: texts.length })),
  )
