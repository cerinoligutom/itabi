import pg from 'pg'
import { expect, onTestFinished, test, vi } from 'vitest'

import { testDatabase } from './database.ts'

const open = async () => {
  const { pool, close } = await testDatabase()
  onTestFinished(close)
  return pool
}

test('the database of this worktree answers, and is a Postgres 18', async () => {
  const { rows } = await (await open()).query('show server_version_num')
  expect(rows[0].server_version_num).toMatch(/^18\d{4}$/)
})

test('each one is empty and apart from the others', async () => {
  const [one, two] = [await open(), await open()]
  await one.query('create table a (b int)')
  await expect(two.query('select from a')).rejects.toThrow('does not exist')
})

test('it is gone once it is closed', async () => {
  const other = await open()
  const { pool, close } = await testDatabase()
  const { rows } = await pool.query('select current_database() as name').finally(close)
  const left = await other.query('select from pg_database where datname = $1', [rows[0].name])
  expect(left.rowCount).toBe(0)
})

test.each(['connect', 'create'])(
  'when %s fails, close both, keep the first error and drop nothing',
  async (step) => {
    onTestFinished(() => void vi.restoreAllMocks())
    const error = new Error(step === 'connect' ? 'connection lost' : 'already exists')
    const client = pg.Client.prototype
    vi.spyOn(client, 'connect').mockImplementation(async () => {
      if (step === 'connect') throw error
    })
    const query = vi.spyOn(client, 'query').mockRejectedValue(error)
    const end = vi.spyOn(client, 'end').mockRejectedValue(new Error('close failed'))
    const poolEnd = vi.spyOn(pg.Pool.prototype, 'end')

    await expect(testDatabase()).rejects.toBe(error)
    expect(end).toHaveBeenCalledOnce()
    expect(poolEnd).toHaveBeenCalledOnce()
    expect(query).toHaveBeenCalledTimes(step === 'connect' ? 0 : 1)
    if (step === 'create')
      expect(query).toHaveBeenCalledWith(expect.stringMatching(/^create database /))
  },
  1000,
)
