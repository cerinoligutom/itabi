// Removes the database of a worktree, which may be gone already: node scripts/worktree/remove.ts /PATH/TO/WORKTREE
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { removeDatabase } from './database.ts'

const folder = process.argv[2] ?? ''
const look = (path: string) => lstatSync(path, { throwIfNoEntry: false })
const refuse = (why: string) => {
  console.error(`Nothing was removed. “${folder}” ${why}`)
  process.exit(1)
}

if (resolve(folder) !== folder) refuse('is not a full path, as “git worktree list” shows it')
const there = look(folder)
const real = there ? folder : dirname(folder)
if (there?.isSymbolicLink() || realpathSync.native(real) !== real)
  refuse('is a link, or behind one')
// Only the main checkout has a folder of that name. In a worktree it is a file
if (there && !look(join(folder, '.git'))?.isFile()) refuse('is the main checkout, or no worktree')

try {
  const found = removeDatabase(folder)
  console.log(`${found ? 'Removed the database' : 'There is no database'} of ${folder}`)
} catch (error) {
  refuse(`may still have a database. ${(error as Error).message}`)
}
