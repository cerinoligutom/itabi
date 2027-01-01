/**
 * For tests. A copy of a record or a list, with one part that reads as it was the first time and as
 * `later` from then on, as a live record can. Reading it twice then shows in the result.
 */
export const changing = <Held extends object>(
  held: Held,
  part: keyof Held,
  later: unknown,
): Held => {
  const copy = (Array.isArray(held) ? [...held] : { ...held }) as Held
  const first = held[part]
  let reads = 0
  return Object.defineProperty(copy, part, { get: () => (reads++ === 0 ? first : later) })
}
