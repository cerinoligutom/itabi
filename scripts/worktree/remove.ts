// Removes the database of a worktree before the worktree goes, or afterwards: node scripts/worktree/remove.ts /PATH/TO/WORKTREE
import { existsSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'

import { removeDatabase } from './database.ts'

// Without a path it would take the one of the folder it is run from, which may be the main checkout
const given = process.argv[2]
if (!given) throw new Error('Say which worktree: node scripts/worktree/remove.ts /PATH/TO/WORKTREE')
console.log(removeDatabase(existsSync(given) ? realpathSync(given) : resolve(given)))
