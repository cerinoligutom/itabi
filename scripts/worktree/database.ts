// A Postgres for this worktree alone, in a container of its own. Nothing here touches any other container
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

import { here, read, save, settingsHere } from './settings.ts'

// postgres:18.7-alpine, by its digest, so that the same one runs everywhere
const IMAGE = 'postgres@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5'
// The one thing by which a container is known as ours. Docker compares all of it
const label = (folder: string) => `com.zeferinix.itabi.worktree=${folder}`

const docker = (args: string[], env = {}) => {
  const run = spawnSync('docker', args, { encoding: 'utf8', env: { ...process.env, ...env } })
  return { ok: run.status === 0, out: run.stdout?.trim(), error: run.stderr?.trim() }
}
const must = (...given: Parameters<typeof docker>) => {
  const { ok, out, error } = docker(...given)
  if (!ok) throw new Error(`Docker says: ${error}`)
  return out
}
const runs = () => docker(['info']).ok
const find = (folder: string) =>
  must(['ps', '--all', '--quiet', '--no-trunc', '--filter', `label=${label(folder)}`])
// With the folder that the image makes for its data, and that has no name
const remove = (id: string) => must(['rm', '--force', '--volumes', id])

/** Makes the database, or starts it again, and gives its address */
export const startDatabase = async () => {
  if (!runs()) throw new Error('Docker is not installed or not running. Start it first.')
  const settings = settingsHere()
  const { DATABASE_NAME: name, DATABASE_PORT: port } = settings
  let id = find(here)
  if (id && !settings.DATABASE_PASSWORD) {
    // Left over from an earlier worktree in this folder
    remove(id)
    id = ''
  }
  const password = (settings.DATABASE_PASSWORD ??= randomBytes(24).toString('hex'))
  save(settings)
  if (id) must(['start', id])
  else {
    const env = { POSTGRES_USER: 'itabi', POSTGRES_DB: name, POSTGRES_PASSWORD: password }
    const names = Object.keys(env).flatMap((key) => ['--env', key])
    const own = ['--name', `itabi-postgres-${port}`, '--label', label(here)]
    // Reached from this computer only
    const open = ['--publish', `127.0.0.1:${port}:5432`]
    id = must(['run', '--detach', ...own, ...open, ...names, IMAGE], env)
  }
  // While the image sets itself up, it answers only inside, so ask by the network
  for (let tries = 0; !docker(['exec', id, 'pg_isready', '--host', '127.0.0.1']).ok; tries++) {
    if (tries > 120) throw new Error(`The database does not answer. See: docker logs ${id}`)
    await wait(250)
  }
  return `postgres://itabi:${password}@127.0.0.1:${port}/${name}`
}

/** Removes what startDatabase made for the worktree in that folder, and nothing else */
export const removeDatabase = (folder: string) => {
  if (runs()) {
    const id = find(folder)
    if (id) remove(id)
    return id ? `Removed the database of ${folder}` : `There is no database of ${folder}`
  }
  if (!read(folder).includes('DATABASE_PASSWORD=')) return `No database was made for ${folder}`
  throw new Error(`There is a database of ${folder}. Start Docker, so that it can be removed`)
}
