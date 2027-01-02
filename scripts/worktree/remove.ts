// Removes the database of a worktree, which may be gone already: node scripts/worktree/remove.ts /PATH/TO/WORKTREE
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { removeDatabase, worktrees } from './database.ts'

const folder = process.argv[2] ?? ''
const look = (path: string) => lstatSync(path, { throwIfNoEntry: false })
const refuse = (why: string) => {
  console.error(`Nothing was removed. “${folder}” ${why}`)
  process.exit(1)
}

if (resolve(folder) !== folder) refuse('is not a full path, as “git worktree list” shows it')
let real = folder
while (!look(real)) real = dirname(real)
if (look(real)?.isSymbolicLink() || realpathSync.native(real) !== real)
  refuse('is a link, or behind one')
if (real === folder) {
  // Git can still list a worktree whose folder has been replaced. Ask from both ends.
  const [main, ...linked] = worktrees(import.meta.dirname)
  const wrong = 'is the main checkout, or no worktree of this repository'
  if (!linked.includes(folder) || !look(join(folder, '.git'))?.isFile()) refuse(wrong)
  try {
    if (worktrees(folder)[0] !== main) refuse(wrong)
  } catch {
    refuse(wrong)
  }
}

try {
  const found = removeDatabase(folder)
  console.log(`${found ? 'Removed the database' : 'There is no database'} of ${folder}`)
} catch (error) {
  refuse(`may still have a database. ${(error as Error).message}`)
}
