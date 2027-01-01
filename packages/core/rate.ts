import { day, type Day } from './day.ts'
import { checked, currency, money, type Currency, type Money } from './money.ts'
import { isText } from './text.ts'

/** What one whole unit of `from`, such as one dollar, is worth in units of `to`, on one day */
export type Rate = {
  readonly from: Currency['code']
  readonly to: Currency['code']
  /** Decimal text such as "58.125", never a floating-point number */
  readonly value: string
  readonly day: Day
  readonly source: string
}

const DECIMAL = /^(0|[1-9]\d*)(\.\d+)?$/

export const rate = ({ from, to, value, day: on, source }: Rate): Rate => {
  // The pattern alone would take a number, by turning it into text first
  if (typeof value !== 'string' || !DECIMAL.test(value) || !/[1-9]/.test(value)) {
    throw new RangeError('a rate is decimal text above zero')
  }
  if (!isText(from) || !isText(to) || !isText(source)) {
    throw new RangeError('a rate has two codes and a source')
  }
  return { from, to, value, day: day(on), source }
}

// The one place where converting rounds. The rule: half away from zero. Half a unit or more goes to the
// next unit further from zero, less than half is dropped. So 0.5 becomes 1 and -0.5 becomes -1, and a
// refund at the same rate converts to exactly minus the purchase. Neither number here is negative, and
// convert() puts the sign back afterwards
const rounded = (top: bigint, bottom: bigint): bigint => (2n * top + bottom) / (2n * bottom)

/** Converts an amount into another currency, exact up to the one rounding at the end */
export const convert = (amount: Money, from: Currency, to: Currency, by: Rate): Money => {
  const { minor, currency: line } = checked(amount)
  if (line !== from.id) throw new TypeError('the amount is not in this currency')
  const { value, from: source, to: wanted } = rate(by)
  if (source !== from.code || wanted !== to.code) {
    throw new TypeError('the rate is for other currencies')
  }
  const target = currency(to)
  const [whole = '', fraction = ''] = value.split('.')
  const units = BigInt(Math.abs(minor)) * BigInt(whole + fraction) * 10n ** BigInt(target.decimals)
  const result = rounded(units, 10n ** BigInt(fraction.length + currency(from).decimals))
  return money((minor < 0 ? -1 : 1) * Number(result), target.id)
}
