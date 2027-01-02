// Everything that the server needs to answer. Whatever runs it hands over the environment and each request
import pg from 'pg'

import { openApi, type Who } from './api/index.ts'
import { openList, prepare } from './list/index.ts'
import { codeOf, log } from './log.ts'
import { readSettings } from './settings.ts'

export type { Asker, Who } from './api/index.ts'

/** Does not start with a wrong setting, without its database, or without the part that says who is asking */
export const openServer = async (env: Record<string, string | undefined>, who: Who) => {
  const api = openApi(who)
  const { DATABASE_URL } = readSettings(env)
  const pool = new pg.Pool({ connectionString: DATABASE_URL })
  // Without this, a connection that breaks while nobody uses it stops the whole server. The pool opens a new one by itself
  pool.on('error', (error) => log('idle', error))
  try {
    await prepare(pool)
    return { answer: api(await openList(pool)), close: () => pool.end() }
  } catch (error) {
    await pool.end()
    // The error itself can name the address of the database
    throw new Error(`The server does not start: its database says ${codeOf(error)}`)
  }
}
