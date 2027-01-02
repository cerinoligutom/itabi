// A made-up clone and a made-up gh for the tests of apply.ts and compare.ts. This gh notes what it is asked and sends
// nothing, and the scripts run in the made-up folder. So no test reaches GitHub, whatever the scripts do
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

/** A folder with a repository that has these remotes, by name */
export const standIn = (remotes: Record<string, string>) => {
  const home = mkdtempSync(join(tmpdir(), 'itabi-github-'))
  const book = join(home, 'book')
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd })
  const make = (folder: string, all: Record<string, string>) => {
    mkdirSync(folder)
    git(folder, 'init', '-q')
    for (const [name, address] of Object.entries(all)) git(folder, 'remote', 'add', name, address)
    return folder
  }
  make(book, remotes)
  for (const folder of ['scripts/git', 'scripts/github'])
    cpSync(resolve(import.meta.dirname, '../..', folder), join(book, folder), { recursive: true })
  mkdirSync(join(home, 'bin'))
  writeFileSync(join(home, 'bin/gh'), GH, { mode: 0o755 })

  const noted = join(home, 'bin/calls')
  // Nobody's login goes along either
  const own = Object.entries(process.env).filter(([name]) => !/^(GH|GITHUB)_/.test(name))
  const env = {
    ...Object.fromEntries(own),
    GH_CONFIG_DIR: join(home, 'nobody'),
    PATH: `${join(home, 'bin')}:${process.env.PATH}`,
  }
  return {
    /** Another repository beside it */
    other: (name: string, all: Record<string, string>) => make(join(home, name), all),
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
