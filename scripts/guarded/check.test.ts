import '../git/by-folder.ts'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

let home = ''
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd: home,
  })
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(home, path)), { recursive: true })
  writeFileSync(join(home, path), text)
}
const commit = () => {
  git('add', '-A')
  git('commit', '-qm', 'a change')
}
const check = (...args: string[]) => {
  const out = join(home, '.git', 'output')
  writeFileSync(out, '')
  execFileSync('node', [resolve('scripts/guarded/check.ts'), 'main', ...args], {
    cwd: home,
    env: { ...process.env, GITHUB_OUTPUT: out },
  })
  return readFileSync(out, 'utf8').trim()
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'guarded-'))
  git('init', '-q', '-b', 'main')
  write('.github/guarded.txt', '.github\npackages/core\n')
  write('package.json', JSON.stringify({ scripts: { check: 'all of it' }, dependencies: {} }))
  write('packages/core/money.ts', 'export const money = 1\n')
  commit()
  git('switch', '-qc', 'change')
})
afterEach(() => rmSync(home, { recursive: true }))

test('a new package or a new page needs no approval', () => {
  write(
    'package.json',
    JSON.stringify({ scripts: { check: 'all of it' }, dependencies: { zod: '4' } }),
  )
  write('apps/web/page.ts', 'export const page = 1\n')
  commit()
  expect(check()).toBe('guarded=false')
})

test('a change to a guarded folder does', () => {
  write('packages/core/money.ts', 'export const money = 2\n')
  commit()
  expect(check()).toBe('guarded=true')
})

test('main can inspect the exact candidate without switching the working tree', () => {
  write('packages/core/money.ts', 'export const money = 2\n')
  commit()
  git('switch', '-q', 'main')
  expect(check('change')).toBe('guarded=true')
  expect(check('main')).toBe('guarded=false')
})

test('so does moving a file out of one', () => {
  mkdirSync(join(home, 'packages/features'))
  git('mv', 'packages/core/money.ts', 'packages/features/money.ts')
  commit()
  expect(check()).toBe('guarded=true')
})

test('so does another command in package.json', () => {
  write('package.json', JSON.stringify({ scripts: { check: 'less of it' }, dependencies: {} }))
  commit()
  expect(check()).toBe('guarded=true')
})

test('a change cannot take itself off the list', () => {
  write('.github/guarded.txt', '')
  write('packages/core/money.ts', 'export const money = 3\n')
  commit()
  expect(check()).toBe('guarded=true')
})

test('another repository that GIT_DIR names is not the one that is checked', () => {
  write('packages/core/money.ts', 'export const money = 2\n')
  commit()
  // There, nothing has changed since main
  const other = join(home, '.git', 'other')
  git('clone', '-q', '-b', 'main', '.', other)
  onTestFinished(() => void vi.unstubAllEnvs())
  vi.stubEnv('GIT_DIR', join(other, '.git'))
  expect(check()).toBe('guarded=true')
})
