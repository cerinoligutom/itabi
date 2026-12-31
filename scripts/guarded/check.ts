// On GitHub, for each pull request: node scripts/guarded/check.ts origin/main
// The list is read from main, so a change cannot take itself off it
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

import { guarded, read } from './guarded.ts'

const base = process.argv[2]
if (!base) throw new Error('Say what to compare with, such as origin/main')
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' })

// Without --no-renames, a file moved out of a guarded folder would show only under its new name
const files = git('diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`)
  .split('\0')
  .filter(Boolean)
const found = guarded(read(git('show', `${base}:.github/guarded.txt`)), files)

// Packages come and go, but the commands are the checks themselves
const commands = (version: string) =>
  JSON.stringify(JSON.parse(git('show', `${version}:package.json`)).scripts)
if (commands(base) !== commands('HEAD')) found.push('package.json, its commands')

console.log(
  found.length ? `Guarded, so the owner has to approve:\n${found.join('\n')}` : 'Nothing guarded',
)
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `guarded=${found.length > 0}\n`)
