export const total = (amounts: readonly number[]) => {
  let sum = 0
  let count = 0
  for (const amount of amounts) {
    sum += amount
    count += 1
  }
  return { sum, count, average: count === 0 ? 0 : sum / count }
}
