// Makes a new worktree ready to work in. orca.yaml runs it, and it can be run again at any time: node scripts/worktree/setup.ts
import { execFileSync } from 'node:child_process'

import { startDatabase } from './database.ts'
import { here, name, settingsHere } from './settings.ts'

// Written before the packages are installed, so a worktree made a second later already sees it
const { DATABASE_PASSWORD: _, ...shown } = settingsHere()
execFileSync('pnpm', ['install', '--frozen-lockfile'], { cwd: here, stdio: 'inherit' })
console.log(`\n${name} is ready:`, shown)

// Work on another part needs no database, so this does not stop the set-up
await startDatabase().catch((error: Error) => {
  console.warn(
    `\nONLY THE DATABASE IS MISSING, so the tests of the server fail. ${error.message}\nThen run: node scripts/worktree/setup.ts`,
  )
})
