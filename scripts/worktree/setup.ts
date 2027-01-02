// Makes a new worktree ready to work in. orca.yaml runs it, and it can be run again at any time: node scripts/worktree/setup.ts
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { startDatabase, worktree } from './database.ts'
import { blockOf, pickBlock, settingsFor, write } from './ports.ts'

const FILE = '.env.worktree'
const here = worktree()
const name = process.env.ORCA_WORKSPACE_NAME ?? basename(here)

const others = execFileSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' })
  .split('\n')
  .filter((line) => line.startsWith('worktree '))
  .map((line) => line.slice('worktree '.length))
  .filter((path) => path !== here)

const read = (folder: string) =>
  existsSync(join(folder, FILE)) ? readFileSync(join(folder, FILE), 'utf8') : ''

// Written before the packages are installed, so a worktree made a second later already sees it
if (blockOf(read(here)) === undefined) {
  const taken = new Set(
    others.map((folder) => blockOf(read(folder))).filter((n) => n !== undefined),
  )
  writeFileSync(join(here, FILE), write(settingsFor(pickBlock(name, taken))))
}

execFileSync('pnpm', ['install', '--frozen-lockfile'], { cwd: here, stdio: 'inherit' })
console.log(`\n${name} is ready:\n${read(here)}`)

// Only the tests of the server need the database, so the set-up ends well without it
await startDatabase(here).catch((error: Error) => {
  console.warn(
    `BUT IT HAS NO DATABASE, so the tests of the server fail. Is Docker running?\n${error.message}`,
  )
})
