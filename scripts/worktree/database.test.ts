// With the real Docker, and worktrees in a temporary folder. What needs none is asked with a Docker that does not answer
import '../git/by-folder.ts'
import { execFileSync, spawn } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmdirSync,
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
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()

let home: string
let main: string
let remove: string
beforeAll(() => {
  home = realpathSync.native(mkdtempSync(join(tmpdir(), 'itabi-worktree-')))
  main = join(home, 'main')
  mkdirSync(join(home, 'bin'))
  writeFileSync(join(home, 'bin/pnpm'), '#!/bin/sh\n', { mode: 0o755 })
  execFileSync('git', ['init', '-q', main])
  remove = join(main, 'remove.ts')
  copyFileSync('package.json', join(main, 'package.json'))
  copyFileSync('scripts/worktree/remove.ts', remove)
  copyFileSync('scripts/worktree/database.ts', join(main, 'database.ts'))
  cpSync('scripts/git', join(home, 'git'), { recursive: true })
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
  const [one, two] = [withDatabase('group/a'), withDatabase('group/a ')]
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

  expect(await run(remove, [one])).toEqual({ status: 0, says: `Removed the database of ${one}\n` })
  expect(await run(remove, [one])).toMatchObject({
    status: 0,
    says: expect.stringMatching(/There is no database of/),
  })
  expect(look(two).State.Running).toBe(true)
  // Both the worktree and its parent are gone already
  git('worktree', 'remove', '--force', one)
  git('worktree', 'remove', '--force', two)
  rmdirSync(join(home, 'group'))
  expect(await run(remove, [two])).toEqual({ status: 0, says: `Removed the database of ${two}\n` })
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
  expect(await run(remove, [folder])).toMatchObject({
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
  for (const path of [folder, join(home, 'gone'), join(home, 'gone', 'also', 'gone')])
    expect(await run(remove, [path], home, OFF)).toMatchObject({
      status: 1,
      says: expect.stringMatching(/may still have a database/),
    })
})

test('a final carriage return belongs to the worktree name', async () => {
  const neighbour = worktree('end')
  const folder = worktree('end\r')
  const file = join(folder, '.env.worktree')
  const { status, says } = await run(SET_UP, [], folder, OFF)
  expect(status).toBe(0)
  expect(says).toContain('NO DATABASE')
  expect(existsSync(join(neighbour, '.env.worktree'))).toBe(false)
  expect(existsSync(file)).toBe(true)
  expect((await run(remove, [folder], main, OFF)).says).toContain('may still have a database')
})

test('the set-up only prints the three ports from an old file', async () => {
  const folder = worktree('old')
  const ports = 'WEB_PORT=4100\nAPI_PORT=4101\nMETRO_PORT=4102\n'
  writeFileSync(join(folder, '.env.worktree'), ports + 'DATABASE_PASSWORD=made-up\n')
  const { says } = await run(SET_UP, [], folder, OFF)
  expect(says).toContain(ports)
  expect(says).not.toContain('made-up')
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
    [join(link, 'gone', 'inside'), 'behind one'],
    [main, 'is the main checkout'],
    [home, 'or no worktree'],
  ] as const) {
    const ran = await run(remove, path === undefined ? [] : [path], folder, OFF)
    expect(ran.status).toBe(1)
    expect(ran.says).toContain(why)
  }
})

test('a .git file alone does not make a linked worktree of this repository', async () => {
  const other = join(home, 'other')
  const foreign = join(home, 'foreign')
  git('clone', '-q', '--separate-git-dir', join(home, 'separate'), main, other)
  git('-C', other, 'worktree', 'add', '-q', '--detach', foreign)
  const fake = join(home, 'fake')
  mkdirSync(fake)
  const replaced = worktree('replaced')
  for (const folder of [fake, replaced]) writeFileSync(join(folder, '.git'), 'no worktree\n')
  for (const folder of [other, foreign, fake, replaced]) {
    const ran = await run(remove, [folder], other, OFF)
    expect(ran.status).toBe(1)
    expect.soft(ran.says).toContain('no worktree')
  }
})

test('the folder decides which repository is meant, not the variables of git', async () => {
  const folder = worktree('mine')
  const other = join(home, 'astray')
  const foreign = join(home, 'astray-linked')
  git('clone', '-q', main, other)
  git('-C', other, 'worktree', 'add', '-q', '--detach', foreign)
  const astray = { ...OFF, GIT_DIR: join(other, '.git'), GIT_WORK_TREE: other }

  expect((await run(SET_UP, [], folder, astray)).says).toContain('mine is ready')
  expect(existsSync(join(folder, '.env.worktree'))).toBe(true)
  expect(existsSync(join(other, '.env.worktree'))).toBe(false)

  const wrong = await run(remove, [foreign], folder, astray)
  expect(wrong).toMatchObject({ status: 1, says: expect.stringContaining('no worktree of this') })
  // This one is taken, and only Docker is missing
  expect((await run(remove, [folder], folder, astray)).says).toContain('may still have a database')
}, 30_000)
