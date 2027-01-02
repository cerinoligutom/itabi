// On GitHub, with main checked out: node scripts/guarded/check.ts BASE MERGE
// The list is read from main, so a change cannot take itself off it
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

import '../git/by-folder.ts'
import { guarded, read } from './guarded.ts'

const base = process.argv[2]
const candidate = process.argv[3] ?? 'HEAD'
if (!base) throw new Error('Say what to compare with, such as origin/main')
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })

// Without --no-renames, a file moved out of a guarded folder would show only under its new name
const files = git('diff', '--name-only', '--no-renames', '-z', `${base}...${candidate}`)
  .split('\0')
  .filter(Boolean)
const found = guarded(read(git('show', `${base}:.github/guarded.txt`)), files)

// Packages come and go, but the commands are the checks themselves
const commands = (version: string) =>
  JSON.stringify(JSON.parse(git('show', `${version}:package.json`)).scripts)
if (commands(base) !== commands(candidate)) found.push('package.json, its commands')

console.log(
  found.length
    ? `Guarded, so the owner has to approve: ${JSON.stringify(found)}`
    : 'Nothing guarded',
)
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `guarded=${found.length > 0}\n`)
