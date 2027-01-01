declare const isDay: unique symbol

/** A calendar date without a time zone, such as 2027-03-03. As text, days sort in the order of time */
export type Day = string & { readonly [isDay]: true }

const daysIn = (year: number, month: number): number => {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

export const day = (text: string): Day => {
  // The pattern alone would take a list of one day, and hand the list back
  if (typeof text !== 'string') throw new RangeError('not a day')
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)?.map(Number) ?? []
  if (!year || !month || month > 12 || !date || date > daysIn(year, month)) {
    throw new RangeError('not a day')
  }
  return text as Day
}
