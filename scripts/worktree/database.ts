// A Postgres for the tests of one worktree, in a container of its own. All about it is asked from that container each time
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

// For setup.ts and remove.ts as well, and for the pnpm that the set-up starts
import '../git/by-folder.ts'

// postgres:18.7-alpine, by its digest, so that the same one runs everywhere
const IMAGE = 'postgres@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5'
const LABEL = 'com.zeferinix.itabi.worktree'
const USER = 'itabi'

/** Git adds one newline. A space or a carriage return before it belongs to the name */
export const worktree = () =>
  execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).slice(0, -1)

/** The main checkout first, then its linked worktrees. With -z git gives the paths unquoted */
export const worktrees = (cwd: string) =>
  execFileSync('git', ['worktree', 'list', '--porcelain', '-z'], {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
  })
    .split('\0')
    .filter((field) => field.startsWith('worktree '))
    .map((field) => field.slice('worktree '.length))

export const nameFor = (folder: string) =>
  `itabi-postgres-${createHash('sha256').update(folder).digest('hex').slice(0, 32)}`

const docker = (args: string[], env = {}) =>
  spawnSync('docker', args, { encoding: 'utf8', env: { ...process.env, ...env } })
const must = (...args: string[]) => {
  const { status, stdout, stderr, error } = docker(args)
  if (status !== 0) throw new Error(`Docker does not answer: ${stderr?.trim() || error?.message}`)
  return stdout.trim()
}

/** The container with the name and the label of that folder */
const find = (folder: string) => {
  const name = nameFor(folder)
  const id = must('ps', '--all', '--quiet', '--no-trunc', '--filter', `name=^/?${name}$`)
  if (!id) return undefined
  const [{ Config, NetworkSettings }] = JSON.parse(must('container', 'inspect', id))
  if (Config.Labels[LABEL] !== folder) throw new Error(`${name} is not the database of ${folder}`)
  const env = (key: string) =>
    Config.Env.find((line: string) => line.startsWith(`${key}=`))?.slice(key.length + 1)
  const open = NetworkSettings.Ports['5432/tcp']?.[0]
  const password: string = env('POSTGRES_PASSWORD')
  return { id, host: open?.HostIp, port: Number(open?.HostPort), user: USER, password }
}

/** Makes the database unless it is there, and says how to reach it */
export const startDatabase = async (folder: string) => {
  let problem = ''
  if (!find(folder)) {
    const own = ['--name', nameFor(folder), '--label', `${LABEL}=${folder}`]
    // Only this computer reaches it. It keeps nothing: the data lies in memory, and it is gone once it stops
    const how = ['--publish', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql', '--rm']
    const env = ['--env', `POSTGRES_USER=${USER}`, '--env', 'POSTGRES_PASSWORD']
    const secret = { POSTGRES_PASSWORD: randomBytes(24).toString('hex') }
    const { status, stderr } = docker(['run', '--detach', ...own, ...how, ...env, IMAGE], secret)
    if (status !== 0) problem = stderr.trim()
  }
  for (let tries = 0; tries < 120; tries++) {
    const found = find(folder)
    // A name exists only once. If another set-up was quicker, its container shows up here a moment later
    if (!found && (!problem || tries > 20)) throw new Error(`Docker made no database. ${problem}`)
    // While the image sets itself up, it answers only inside, so ask by the network
    if (found?.port && docker(['exec', found.id, 'pg_isready', '--host', '127.0.0.1']).status === 0)
      return found
    await wait(250)
  }
  throw new Error(`The database does not answer. See: docker logs ${nameFor(folder)}`)
}

/** Whether there was one to remove. Throws if Docker cannot say */
export const removeDatabase = (folder: string) => {
  const found = find(folder)
  if (found) must('rm', '--force', found.id)
  return found !== undefined
}
