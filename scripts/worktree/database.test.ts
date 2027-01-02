// The set-up and the clean-up, with stand-ins for Docker and pnpm that write down what they are asked
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, beforeEach, expect, test } from 'vitest'

let home: string
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'itabi-worktree-')))
  spawnSync('git', ['init', '-q', home])
  const stand = (name: string, script: string) =>
    writeFileSync(join(home, name), `#!/bin/sh\n${script}`, { mode: 0o755 })
  stand('pnpm', '')
  stand(
    'docker',
    `echo "$*" >> "$HOME/calls"
case "$1" in
  info) test -n "$RUNS" ;;
  ps) printf '%s' "$OURS" ;;
  run) echo made ;;
esac`,
  )
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const run = (script: string, env: Record<string, string> = {}, folder = home) => {
  rmSync(join(home, 'calls'), { force: true })
  const { status, stdout, stderr } = spawnSync(
    'node',
    [resolve('scripts/worktree', script), folder],
    {
      cwd: home,
      encoding: 'utf8',
      env: { PATH: `${home}:${process.env.PATH}`, HOME: home, ...env },
    },
  )
  const calls = join(home, 'calls')
  return {
    status,
    says: stdout + stderr,
    calls: existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : [],
  }
}
const settings = () => readFileSync(join(home, '.env.worktree'), 'utf8')
const password = () => /^DATABASE_PASSWORD=(.+)$/m.exec(settings())?.[1]
const ask = (folder = home) =>
  `ps --all --quiet --no-trunc --filter label=com.zeferinix.itabi.worktree=${folder}`

test('without Docker, the set-up does the rest, says what is missing and ends well', () => {
  const { status, says, calls } = run('setup.ts')
  expect(status).toBe(0)
  expect(says).toContain('is ready')
  expect(says).toContain('ONLY THE DATABASE IS MISSING')
  expect(says).toContain('Docker is not installed or not running')
  expect(calls).toEqual(['info'])
  expect(settings()).toContain('DATABASE_PORT=')
  expect(password()).toBeUndefined()
  // So nothing stands in the way of removing it
  expect(run('remove.ts')).toMatchObject({ status: 0, calls: ['info'] })
})

test('the set-up makes one database, and starts that one again', () => {
  const first = run('setup.ts', { RUNS: '1' })
  const made = first.calls.find((call) => call.startsWith('run '))
  const port = /^DATABASE_PORT=(\d+)$/m.exec(settings())?.[1]
  expect(made).toContain(`--name itabi-postgres-${port} `)
  expect(made).toContain(`--label com.zeferinix.itabi.worktree=${home} `)
  expect(made).toContain(`--publish 127.0.0.1:${port}:5432 `)
  expect(made).toMatch(/ postgres@sha256:[a-f0-9]{64}$/)
  // Other people on the computer can see what a command was given, and a log keeps what was printed
  const secret = password()!
  expect(secret).toMatch(/^[a-f0-9]{48}$/)
  expect(made + first.says).not.toContain(secret)

  const again = run('setup.ts', { RUNS: '1', OURS: 'abc' })
  expect(again.calls.slice(0, 3)).toEqual(['info', ask(), 'start abc'])
  expect(again.calls.join()).not.toMatch(/\b(rm|run)\b/)
  expect(password()).toBe(secret)
})

test('the set-up adds what an older settings file lacks, and keeps the rest', () => {
  const old = 'WEB_PORT=4910\nAPI_PORT=4911\nMETRO_PORT=4912\nDATABASE_NAME=itabi_old\n'
  writeFileSync(join(home, '.env.worktree'), old)
  run('setup.ts')
  for (const line of old.trim().split('\n')) expect(settings()).toContain(line)
  expect(settings()).toContain('DATABASE_PORT=4913')
})

test('the set-up replaces what an earlier worktree in the same folder left', () => {
  const { calls } = run('setup.ts', { RUNS: '1', OURS: 'abc' })
  expect(calls.slice(0, 3)).toEqual(['info', ask(), 'rm --force --volumes abc'])
  expect(calls[3]).toMatch(/^run /)
})

test('the clean-up removes the database of this worktree and asks Docker for nothing else', () => {
  expect(run('remove.ts', { RUNS: '1', OURS: 'abc' })).toMatchObject({
    status: 0,
    calls: ['info', ask(), 'rm --force --volumes abc'],
  })
  expect(run('remove.ts', { RUNS: '1' })).toMatchObject({ status: 0, calls: ['info', ask()] })
})

test('the clean-up needs a path, and takes that of a folder that is gone', () => {
  const gone = join(home, 'gone')
  expect(run('remove.ts', { RUNS: '1', OURS: 'abc' }, gone).calls).toEqual([
    'info',
    ask(gone),
    'rm --force --volumes abc',
  ])
  expect(run('remove.ts', { RUNS: '1', OURS: 'abc' }, '')).toMatchObject({ status: 1, calls: [] })
})

test('the clean-up stops if there is a database that it cannot reach', () => {
  run('setup.ts', { RUNS: '1' })
  const { status, says } = run('remove.ts')
  expect(status).not.toBe(0)
  expect(says).toContain('Start Docker')
})
