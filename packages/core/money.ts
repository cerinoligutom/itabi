import { isText } from './text.ts'

/** A line in the book's own list of currencies. Money names the line, never only its code */
export type Currency = {
  readonly id: string
  readonly code: string
  readonly symbol: string
  readonly decimals: number
}

export const currency = ({ id, code, symbol, decimals }: Currency): Currency => {
  if (!isText(id) || !isText(code) || !isText(symbol)) {
    throw new RangeError('a currency has an ID, a code and a symbol')
  }
  // 8 reaches the smallest unit of a bitcoin, and amounts stay exact up to about 90 million of it
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 8) {
    throw new RangeError('a currency has 0 to 8 decimals')
  }
  return { id, code, symbol, decimals }
}

/** A whole number of the smallest unit of a currency, such as cents or whole yen */
export type Money = { readonly minor: number; readonly currency: Currency['id'] }

// No message here names an amount, so that none ends up in a log or a report
export const money = (minor: number, currency: Currency['id']): Money => {
  if (!Number.isSafeInteger(minor)) throw new RangeError('not a whole amount that is exact')
  if (!isText(currency)) throw new RangeError('an amount names the ID of its currency')
  // -0 becomes 0
  return { minor: minor + 0, currency }
}

/** For an amount that was read from somewhere, and may never have passed money() */
export const checked = ({ minor, currency }: Money): Money => money(minor, currency)

export const add = (a: Money, b: Money): Money => {
  const one = checked(a)
  const other = checked(b)
  if (one.currency !== other.currency) throw new TypeError('amounts of two currencies')
  return money(one.minor + other.minor, one.currency)
}

/** In place of a number beyond the exact range, which is never shown, not even rounded */
export const TOO_LARGE = 'too large'
export type Sum = Money | typeof TOO_LARGE

/** What was added up without a limit, if the result itself is in the exact range */
export const exact = (minor: bigint, currency: Currency['id']): Sum =>
  // Rounding never brings a number back into the range
  Number.isSafeInteger(Number(minor)) ? money(Number(minor), currency) : TOO_LARGE

/**
 * A total of balances, unexplained parts and amounts in one currency. It is too large if its result is, or if one
 * of them is. Hand in each by itself and never the total of a smaller group, because that one passes nothing on.
 */
export const total = (sums: Iterable<Sum>, currency: Currency['id']): Sum => {
  let minor = 0n
  let isTooLarge = false
  for (const sum of sums) {
    // The rest is checked all the same, so that the order has no say in what is refused
    if (sum === TOO_LARGE) {
      isTooLarge = true
      continue
    }
    const one = checked(sum)
    if (one.currency !== currency) throw new TypeError('amounts of two currencies')
    minor += BigInt(one.minor)
  }
  return isTooLarge ? TOO_LARGE : exact(minor, currency)
}

/**
 * Splits an amount by shares, such as [1, 1, 1] for three equal parts. The parts add up to the amount.
 * Each part is first cut down to a whole unit. The units left over go one each to the parts that lost
 * the most by that, the earlier one first. A negative amount splits like a positive one, so that a
 * refund mirrors its purchase. Devices work the parts out again from an entry, so this never changes.
 */
export const split = (amount: Money, shares: readonly number[]): Money[] => {
  const { minor, currency } = checked(amount)
  if (!Array.isArray(shares)) throw new RangeError('shares must be a list')
  // Read each position once, including any missing from the original length.
  const weights = Array.from({ length: shares.length }, (_, index) => {
    const share = shares[index]
    if (!Number.isSafeInteger(share) || share < 0) throw new RangeError('invalid share')
    return BigInt(share)
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0n)
  if (total === 0n) throw new RangeError('at least one share must be positive')

  const whole = BigInt(Math.abs(minor))
  const parts = weights.map((weight) => {
    const product = whole * weight
    return { units: product / total, lost: product % total }
  })
  let left = parts.reduce((rest, part) => rest - part.units, whole)
  // The sort keeps the earlier of two equal parts first
  for (const part of parts.toSorted((a, b) => Number(b.lost - a.lost))) {
    if (left === 0n) break
    part.units += 1n
    left -= 1n
  }
  const sign = minor < 0 ? -1 : 1
  return parts.map((part) => money(sign * Number(part.units), currency))
}
