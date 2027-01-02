import { expect, test } from 'vitest'

import { testDatabase } from './database.ts'

test('the database of this worktree answers, and is a Postgres 18', async () => {
  const { pool, close } = await testDatabase()
  const { rows } = await pool.query('show server_version_num')
  await close()
  expect(rows[0].server_version_num).toMatch(/^18\d{4}$/)
})

test('each file of tests gets an empty one of its own, which goes at the end', async () => {
  const [one, two] = [await testDatabase(), await testDatabase()]
  await one.pool.query('create table a (b int)')
  await expect(two.pool.query('select from a')).rejects.toThrow('does not exist')
  const { rows } = await one.pool.query('select current_database() as name')
  await one.close()
  const left = await two.pool.query('select from pg_database where datname = $1', [rows[0].name])
  await two.close()
  expect(left.rowCount).toBe(0)
})
