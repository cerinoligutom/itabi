// Several worktrees run side by side, so each one gets ten ports of its own and a database name of its own
const FIRST = 4100
const SIZE = 10
const BLOCKS = 89

export type Settings = Record<
  'WEB_PORT' | 'API_PORT' | 'METRO_PORT' | 'DATABASE_PORT' | 'DATABASE_NAME',
  string
> & {
  /** Only once a database was made */
  DATABASE_PASSWORD?: string
}

const start = (name: string) => {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % BLOCKS
  return sum
}

/** The first free block, counted from one that the name decides, so a worktree made again gets the same ports */
export const pickBlock = (name: string, taken: ReadonlySet<number>) => {
  const from = start(name)
  for (let step = 0; step < BLOCKS; step++) {
    const block = (from + step) % BLOCKS
    if (!taken.has(block)) return block
  }
  throw new Error(`All ${BLOCKS} blocks of ports are taken. Remove a worktree first`)
}

export const settingsFor = (name: string, block: number): Settings => ({
  WEB_PORT: String(FIRST + block * SIZE),
  API_PORT: String(FIRST + block * SIZE + 1),
  METRO_PORT: String(FIRST + block * SIZE + 2),
  DATABASE_PORT: String(FIRST + block * SIZE + 3),
  DATABASE_NAME: `itabi_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`.slice(0, 63),
})

export const write = (settings: Settings) =>
  Object.entries(settings)
    .map(([key, value]) => `${key}=${value}\n`)
    .join('')

export const parse = (file: string): Partial<Settings> =>
  Object.fromEntries([...file.matchAll(/^(\w+)=(.*)$/gm)].map(([, key, value]) => [key, value]))

/** Which block a worktree's settings file belongs to, or nothing if it has none */
export const blockOf = (file: string) => {
  const port = Number(/^WEB_PORT=(\d+)$/m.exec(file)?.[1])
  return Number.isInteger(port) ? (port - FIRST) / SIZE : undefined
}
