// Sets up the hooks of the folder it runs in. “pnpm install” runs it by the command "prepare", and only in the main
// checkout, because a linked worktree shares the hooks of that one. Lefthook goes by the variables of git as well
import './by-folder.ts'
import { execFileSync } from 'node:child_process'

execFileSync('lefthook', ['install'], { stdio: 'inherit' })
