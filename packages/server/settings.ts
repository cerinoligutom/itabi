// Every setting of the server, and the only place of ours that looks at the environment
import { isIPv4 } from 'node:net'

/** `form` is what the error says instead of the value */
type Setting = { required: boolean; form: string; fits: (value: string) => boolean }

/**
 * One form, with every part of it written out. Where a part is missing, the driver takes PGPORT, PGPASSWORD or PGSSLMODE instead, and what stands
 * behind the question mark can name another host, port or user than the one in front. So a slip could lead to another database, or switch off encryption
 *
 * - user: up to 63 letters, digits, and . _ -
 * - password: letters, digits, and . _ ~ - with anything else as %20 and the like
 * - host: a name or an IPv4 address. No IPv6 address and no socket
 * - port: 1 to 65535
 * - database: up to 63 letters, digits, and _ -  Postgres itself cuts off what is longer
 * - sslmode: `verify-full` encrypts and checks who answers. `disable` does neither, for a database on the same machine or in the next container
 */
const ADDRESS =
  /^postgres:\/\/[\w.-]{1,63}:((?:[\w.~-]|%[\da-fA-F]{2})+)@([\w.-]{1,253}):([1-9]\d{0,4})\/[\w-]{1,63}\?sslmode=(?:disable|verify-full)$/
/** The last part has to begin with a letter, because the system reads 5432 or 127.1 as an address */
const HOST = /^([\w-]+\.)*[a-zA-Z][\w-]*$/
const isAddress = (value: string) => {
  const [, password, host = '', port] = ADDRESS.exec(value) ?? []
  if (password === undefined) return false
  try {
    // Postgres would read a password up to the first zero only
    if (decodeURIComponent(password).includes('\0')) return false
  } catch {
    return false
  }
  return Number(port) <= 65_535 && (isIPv4(host) || HOST.test(host))
}

export const SETTINGS = {
  DATABASE_URL: {
    required: true,
    form: 'postgres://<user>:<password>@<host>:<port>/<database>?sslmode=<disable or verify-full>',
    fits: isAddress,
  },
} as const satisfies Record<string, Setting>

type Read<T> = { [K in keyof T]: T[K] extends { required: true } ? string : string | undefined }

/** Throws if any is missing or wrong, and names each of them, but never says what it was set to */
export const readSettings = <T extends Record<string, Setting> = typeof SETTINGS>(
  env: Record<string, string | undefined>,
  settings = SETTINGS as unknown as T,
): Read<T> => {
  const wrong: string[] = []
  const read = Object.entries(settings).map(([name, { required, form, fits }]) => {
    // Left empty is the same as left out
    const value = env[name] || undefined
    if (value === undefined && required) wrong.push(`${name} is missing, as ${form}`)
    if (value !== undefined && !fits(value)) wrong.push(`${name} is wrong, and has to be ${form}`)
    return [name, value]
  })
  if (wrong.length) throw new Error(`The server does not start: ${wrong.join('. ')}`)
  return Object.fromEntries(read) as Read<T>
}
