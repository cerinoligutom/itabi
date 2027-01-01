/** What is in braces, and neither a list nor null */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Writes a value in the one way of RFC 8785: parts in the order of their names, and nothing between them.
 * A part that is undefined is left out. What an entry cannot hold is refused, such as a fraction, -0
 * or half a character. The language already writes text and whole numbers as the RFC has them.
 */
export const canonical = (value: unknown): string => {
  if (value === null || typeof value === 'boolean') return String(value)
  if (Number.isSafeInteger(value) && !Object.is(value, -0)) return JSON.stringify(value)
  // With “u”, a whole pair is one character, so only a half matches
  if (typeof value === 'string' && !/[\ud800-\udfff]/u.test(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${Array.from(value, (one) => canonical(one)).join(',')}]`
  if (!isRecord(value)) throw new RangeError('an entry cannot hold this')
  const parts = Object.entries(value).filter(([, held]) => held !== undefined)
  parts.sort(([a], [b]) => (a < b ? -1 : 1))
  return `{${parts.map(([name, held]) => `${canonical(name)}:${canonical(held)}`).join(',')}}`
}

/** Whether a text keeps to 65,536 bytes in UTF-8 and 16 levels of brackets. It need not be JSON */
export const fits = (text: string): boolean => {
  let bytes = 0
  let level = 0
  let quoted = false
  for (let at = 0; at < text.length && bytes <= 65_536 && level <= 16; at++) {
    const unit = text.charCodeAt(at)
    const half = unit >= 0xd800 && unit <= 0xdfff
    // A pair has four bytes, so each half counts two
    bytes += unit < 0x80 ? 1 : unit < 0x800 || half ? 2 : 3
    const sign = text[at]
    if (sign === '"') quoted = !quoted
    else if (quoted && sign === '\\') {
      // Passes over what follows, which is one byte in any JSON
      at++
      bytes++
    } else if (!quoted && (sign === '[' || sign === '{')) level++
    else if (!quoted && (sign === ']' || sign === '}')) level--
  }
  return bytes <= 65_536 && level <= 16
}
