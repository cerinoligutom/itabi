// A made-up clone and a made-up gh for the tests of apply.ts and compare.ts. This gh notes what it is asked and sends
// nothing, and the scripts run in the made-up folder. So no test reaches GitHub, whatever the scripts do. What is set
// up here takes away the variables of git by itself, so it stays in that folder even if by-folder.ts is wrong
import '../git/by-folder.ts'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const OURS = 'repos/cerinoligutom/itabi'

const GH = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(__dirname + '/calls', JSON.stringify({ args, GIT_DIR: process.env.GIT_DIR }) + '\\n')
const path = args.find((arg) => arg === 'user' || arg.startsWith('repos/')).split('?')[0]
const answer = JSON.parse(readFileSync(__dirname + '/answers', 'utf8'))[path]
if (answer === undefined) process.exit(1)
console.log(typeof answer === 'string' ? answer : JSON.stringify(answer))
`

/** One address or several, by the name of the remote */
type Remotes = Record<string, string | string[]>

/** A folder with a repository that has these remotes, and other settings of git if need be */
export const standIn = (remotes: Remotes, settings: Record<string, string> = {}) => {
  const home = mkdtempSync(join(tmpdir(), 'itabi-github-'))
  const book = join(home, 'book')
  // Nobody's login and nobody's settings go along either
  const own = Object.entries(process.env).filter(
    ([name]) => !/^(GIT_|GH_|GITHUB_|XDG_CONFIG_HOME$)/.test(name),
  )
  const nobody = join(home, 'nobody')
  mkdirSync(nobody)
  const env = {
    ...Object.fromEntries(own),
    GH_CONFIG_DIR: nobody,
    HOME: nobody,
    PATH: `${join(home, 'bin')}:${process.env.PATH}`,
  }
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, env: { ...env, GIT_CONFIG_NOSYSTEM: '1' } })
  const make = (folder: string, all: Remotes) => {
    mkdirSync(folder)
    git(folder, 'init', '-q')
    for (const [name, addresses] of Object.entries(all))
      for (const address of [addresses].flat())
        git(folder, 'config', '--add', `remote.${name}.url`, address)
    return folder
  }
  make(book, remotes)
  for (const [name, value] of Object.entries(settings)) git(book, 'config', name, value)
  for (const folder of ['scripts/git', 'scripts/github'])
    cpSync(resolve(import.meta.dirname, '../..', folder), join(book, folder), { recursive: true })
  mkdirSync(join(home, 'bin'))
  writeFileSync(join(home, 'bin/gh'), GH, { mode: 0o755 })

  const noted = join(home, 'bin/calls')
  return {
    /** Another repository beside it */
    other: (name: string, all: Remotes) => make(join(home, name), all),
    answer: (answers: object) => writeFileSync(join(home, 'bin/answers'), JSON.stringify(answers)),
    /** Runs a script without any argument, so apply.ts only shows its steps */
    run: (script: 'apply' | 'compare', variables: Record<string, string> = {}) => {
      const found = spawnSync('sh', ['-c', 'command -v gh'], { encoding: 'utf8', env })
      if (found.stdout.trim() !== join(home, 'bin/gh')) throw new Error('This is the real gh')
      const { status, stdout, stderr } = spawnSync('node', [`scripts/github/${script}.ts`], {
        cwd: book,
        encoding: 'utf8',
        env: { ...env, ...variables },
      })
      return { status, stdout, stderr, lines: stdout.trim().split('\n') }
    },
    calls: () =>
      existsSync(noted)
        ? readFileSync(noted, 'utf8')
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as { args: string[]; GIT_DIR?: string })
        : [],
    close: () => rmSync(home, { recursive: true, force: true }),
  }
}
