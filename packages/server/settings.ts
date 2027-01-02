// Every setting of the server, and the only place of ours that looks at the environment
import pg from 'pg'

type Setting = { required: boolean; fits: (value: string) => boolean }

/** The address of a Postgres, as its driver reads it. It can hold a password. What it leaves out, the driver fills in by itself */
const postgres = (value: string) => {
  try {
    // Making one connects to nothing
    const taken = Boolean(new pg.Client({ connectionString: value }))
    return taken && /^postgres(ql)?:$/.test(new URL(value).protocol)
  } catch {
    return false
  }
}

export const SETTINGS = {
  DATABASE_URL: { required: true, fits: postgres },
} as const satisfies Record<string, Setting>

type Read<T> = { [K in keyof T]: T[K] extends { required: true } ? string : string | undefined }

/** Throws if any is missing or wrong, and names each of them, but never says what it was set to */
export const readSettings = <T extends Record<string, Setting> = typeof SETTINGS>(
  env: Record<string, string | undefined>,
  settings = SETTINGS as unknown as T,
): Read<T> => {
  const wrong: string[] = []
  const read = Object.entries(settings).map(([name, { required, fits }]) => {
    // Left empty is the same as left out
    const value = env[name] || undefined
    if (value === undefined && required) wrong.push(`${name} is missing`)
    if (value !== undefined && !fits(value)) wrong.push(`${name} is wrong`)
    return [name, value]
  })
  if (wrong.length) throw new Error(`The server does not start: ${wrong.join(', ')}`)
  return Object.fromEntries(read) as Read<T>
}
