import { randomBytes } from 'node:crypto'

import pg from 'pg'
import { inject } from 'vitest'

import type {} from './start.ts'

/** An empty database, for one file of tests */
export const testDatabase = async () => {
  const database = inject('database')
  if ('missing' in database) throw new Error(`These tests need a database. ${database.missing}`)
  const name = `test_${randomBytes(8).toString('hex')}`
  const admin = new pg.Client(database.url)
  await admin.connect()
  await admin.query(`create database ${name}`)
  const url = new URL(database.url)
  url.pathname = name
  const pool = new pg.Pool({ connectionString: url.href, max: 12 })
  const close = async () => {
    await pool.end()
    await admin.query(`drop database ${name} with (force)`)
    await admin.end()
  }
  return { pool, close }
}
