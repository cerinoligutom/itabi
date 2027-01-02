// Makes a new worktree ready to work in. orca.yaml runs it, and it can be run again at any time: node scripts/worktree/setup.ts
import '../git/by-folder.ts'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { startDatabase, worktree, worktrees } from './database.ts'
import { blockOf, pickBlock, settingsFor, write } from './ports.ts'

const FILE = '.env.worktree'
const here = worktree()
const name = process.env.ORCA_WORKSPACE_NAME ?? basename(here)

const others = worktrees(here).filter((path) => path !== here)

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
const ports = read(here).match(/^(WEB|API|METRO)_PORT=\d+$/gm)
console.log(`\n${name} is ready:\n${ports?.join('\n')}`)

// Only the tests of the server need the database, so the set-up ends well without it
await startDatabase(here).catch((error: Error) => {
  console.warn(
    `BUT IT HAS NO DATABASE. Is Docker running? The tests that need Docker fail, including two set-up tests, so pnpm check fails too.\n${error.message}`,
  )
})
