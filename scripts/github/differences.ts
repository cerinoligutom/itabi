// What GitHub adds to a set of rules to describe it. None of it is a setting that we could choose
const ABOUT = new Set([
  'id',
  'node_id',
  'source',
  'source_type',
  'target',
  'created_at',
  'updated_at',
  'current_user_can_bypass',
  '_links',
])

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

/** The parts of a value by name. The order of a list means nothing, and a part that is there twice counts twice */
const parts = (value: object) => {
  if (!Array.isArray(value)) return new Map<string, unknown>(Object.entries(value))
  const named = new Map<string, unknown>()
  for (const item of value as unknown[]) {
    const { type, context } = (isObject(item) ? item : {}) as { type?: string; context?: string }
    const name = type ?? context ?? JSON.stringify(item)
    let key = name
    for (let count = 2; named.has(key); count++) key = `${name} (${count})`
    named.set(key, item)
  }
  return named
}

/** One line for each setting that differs, is missing on GitHub, or is not in the script */
export const differences = (wanted: unknown, found: unknown, path: string[] = []): string[] => {
  const where = path.join(' → ')
  if (!isObject(wanted) || !isObject(found) || Array.isArray(wanted) !== Array.isArray(found)) {
    return wanted === found
      ? []
      : [
          `${where} is ${JSON.stringify(found)} on GitHub and ${JSON.stringify(wanted)} in the script`,
        ]
  }
  const ours = parts(wanted)
  const theirs = parts(found)
  return [...new Set([...ours.keys(), ...theirs.keys()])].flatMap((key) => {
    const here = [...path, key]
    if (!theirs.has(key)) return [`${here.join(' → ')} is missing on GitHub`]
    if (ours.has(key)) return differences(ours.get(key), theirs.get(key), here)
    if (path.length === 0 && ABOUT.has(key)) return []
    return [
      `${here.join(' → ')} is not in the script. GitHub has ${JSON.stringify(theirs.get(key))}`,
    ]
  })
}
