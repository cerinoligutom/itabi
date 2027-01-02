import { randomBytes } from 'node:crypto'

import pg from 'pg'
import { inject } from 'vitest'

import type {} from './start.ts'

/** An empty database of its own. Whoever opens one hands `close` to onTestFinished or afterAll straight away */
export const testDatabase = async () => {
  const server = inject('database')
  if ('missing' in server) throw new Error(`These tests need a database. ${server.missing}`)
  const { host, port, user, password } = server
  const database = `test_${randomBytes(8).toString('hex')}`
  const admin = new pg.Client({ host, port, user, password, database: user })
  const pool = new pg.Pool({ host, port, user, password, database, max: 12 })
  try {
    await admin.connect()
    await admin.query(`create database ${database}`)
  } catch (error) {
    await Promise.allSettled([pool.end(), admin.end()])
    throw error
  }
  const close = async () => {
    try {
      await pool.end()
      // Postgres waits for connections that are still closing. “with (force)” would cut them off, and that error reaches the tests
      await admin.query(`drop database if exists ${database}`)
    } finally {
      await admin.end()
    }
  }
  return { pool, close }
}
