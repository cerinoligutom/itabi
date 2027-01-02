// With the real Docker, and worktrees in a temporary folder. What needs none is asked with a Docker that does not answer
import { execFileSync, spawn } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { beforeAll, expect, onTestFinished, test } from 'vitest'

import { nameFor, removeDatabase } from './database.ts'

const IMAGE = /const IMAGE = '(.+)'/.exec(readFileSync('scripts/worktree/database.ts', 'utf8'))![1]!
const OFF = { DOCKER_HOST: 'unix:///nowhere' }
const SET_UP = resolve('scripts/worktree/setup.ts')
const REMOVE = resolve('scripts/worktree/remove.ts')
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()

let home: string
let main: string
beforeAll(() => {
  home = realpathSync.native(mkdtempSync(join(tmpdir(), 'itabi-worktree-')))
  main = join(home, 'main')
  mkdirSync(join(home, 'bin'))
  writeFileSync(join(home, 'bin/pnpm'), '#!/bin/sh\n', { mode: 0o755 })
  execFileSync('git', ['init', '-q', main])
  const who = ['-c', 'user.name=a', '-c', 'user.email=a@example.com']
  git(...who, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'a')
  return () => rmSync(home, { recursive: true, force: true })
})
const git = (...args: string[]) => execFileSync('git', args, { cwd: main })

const worktree = (name: string) => {
  const folder = join(home, name)
  git('worktree', 'add', '-q', '--detach', folder)
  return folder
}
const withDatabase = (name: string) => {
  const folder = worktree(name)
  onTestFinished(() => void removeDatabase(folder))
  return folder
}
const run = (script: string, args: string[], cwd = home, env = {}) =>
  new Promise<{ status: number | null; says: string }>((done) => {
    const { ORCA_WORKSPACE_NAME: _, ...rest } = process.env
    const path = `${join(home, 'bin')}:${process.env.PATH}`
    const child = spawn('node', [script, ...args], { cwd, env: { ...rest, PATH: path, ...env } })
    let says = ''
    for (const from of [child.stdout, child.stderr]) from.on('data', (text) => (says += text))
    child.on('close', (status) => done({ status, says }))
  })

test('each worktree gets one database, which goes with it and leaves nothing', async () => {
  // Two set-ups at once for the first, and a second one whose name differs by a space at the end
  const [one, two] = [withDatabase('a'), withDatabase('a ')]
  const ran = await Promise.all([one, one, two].map((folder) => run(SET_UP, [], folder)))
  for (const { status, says } of ran) {
    expect(status).toBe(0)
    expect(says).not.toContain('NO DATABASE')
  }
  const look = (folder: string) => JSON.parse(docker('inspect', nameFor(folder)))[0]
  const made = look(one)
  expect(made.Config).toMatchObject({
    Image: IMAGE,
    Labels: { 'com.zeferinix.itabi.worktree': one },
  })
  expect(made.Mounts).toEqual([])
  expect(made.HostConfig.AutoRemove).toBe(true)
  expect(made.NetworkSettings.Ports['5432/tcp']).toMatchObject([{ HostIp: '127.0.0.1' }])
  const password = made.Config.Env.find((line: string) => line.startsWith('POSTGRES_PASSWORD='))
  expect(ran[0]!.says).not.toContain(password.split('=')[1])
  expect(readFileSync(join(one, '.env.worktree'), 'utf8')).toMatch(/^(\w+_PORT=\d+\n){3}$/)

  expect(await run(REMOVE, [one])).toEqual({ status: 0, says: `Removed the database of ${one}\n` })
  expect(await run(REMOVE, [one])).toMatchObject({
    status: 0,
    says: expect.stringMatching(/There is no database of/),
  })
  expect(look(two).State.Running).toBe(true)
  // A folder that is gone already
  git('worktree', 'remove', '--force', two)
  expect(await run(REMOVE, [two])).toEqual({ status: 0, says: `Removed the database of ${two}\n` })
  expect(docker('ps', '-aq', '--filter', `name=${nameFor(two)}`)).toBe('')
}, 90_000)

test('a container that only has the name is neither used nor removed', async () => {
  const folder = worktree('b')
  const name = nameFor(folder)
  docker('create', '--name', name, '--tmpfs', '/var/lib/postgresql', IMAGE)
  onTestFinished(() => void docker('rm', name))
  const { status, says } = await run(SET_UP, [], folder)
  expect({ status, says }).toMatchObject({
    status: 0,
    says: expect.stringMatching(/NO DATABASE[^]*is not the database of/),
  })
  expect(await run(REMOVE, [folder])).toMatchObject({
    status: 1,
    says: expect.stringMatching(/is not the database of/),
  })
  expect(docker('ps', '-aq', '--filter', `name=${name}`)).not.toBe('')
}, 90_000)

test('without Docker, the set-up does the rest and ends well, and the clean-up does not', async () => {
  const folder = worktree('c')
  const { status, says } = await run(SET_UP, [], folder, OFF)
  expect(status).toBe(0)
  expect(says).toMatch(/c is ready:[^]*NO DATABASE[^]*Docker does not answer/)
  for (const path of [folder, join(home, 'gone')])
    expect(await run(REMOVE, [path], home, OFF)).toMatchObject({
      status: 1,
      says: expect.stringMatching(/may still have a database/),
    })
})

test('the clean-up takes the full path of a worktree, and nothing else', async () => {
  const folder = worktree('d')
  const link = join(home, 'link')
  symlinkSync(folder, link)
  for (const [path, why] of [
    [undefined, 'not a full path'],
    ['.', 'not a full path'],
    [`${folder}/`, 'not a full path'],
    [`${folder}/../d`, 'not a full path'],
    [link, 'is a link'],
    [join(link, 'inside'), 'behind one'],
    [main, 'is the main checkout'],
    [home, 'or no worktree'],
  ] as const) {
    const ran = await run(REMOVE, path === undefined ? [] : [path], folder, OFF)
    expect(ran.status).toBe(1)
    expect(ran.says).toContain(why)
  }
})
