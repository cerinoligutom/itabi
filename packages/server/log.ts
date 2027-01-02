// The one place where the server writes down that something failed
import { getSystemErrorMap } from 'node:util'

import pg from 'pg'

const SYSTEM = new Set([...getSystemErrorMap().values()].map(([name]) => name)).add('ENOTFOUND')

/**
 * The code of Postgres or of the system, such as 57P01 or ECONNREFUSED, and nothing else of an error. Its text can hold what was sent,
 * a password or an address, and so can a code that somebody made up
 */
export const codeOf = (error: unknown): string => {
  try {
    // Drizzle wraps the error of the driver once
    for (const one of [error, (error as Error).cause]) {
      const { code } = (one ?? {}) as { code?: unknown }
      if (typeof code !== 'string') continue
      if (SYSTEM.has(code)) return code
      if (one instanceof pg.DatabaseError && /^[0-9A-Z]{5}$/.test(code)) return code
    }
  } catch {
    // It fails even to say what it is
  }
  return 'unknown'
}

/** `who`: who is asking. `add`, `read`, `print`: the list. `idle`: a connection that nobody used */
export type Step = 'who' | 'add' | 'read' | 'print' | 'idle'
export const log = (failed: Step, error: unknown) =>
  console.error(JSON.stringify({ failed, code: codeOf(error) }))
