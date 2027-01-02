// The settings of this worktree, in a file that git ignores
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import { blockOf, parse, pickBlock, settingsFor, write, type Settings } from './ports.ts'

const FILE = '.env.worktree'
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()

export const here = git('rev-parse', '--show-toplevel')
export const name = process.env.ORCA_WORKSPACE_NAME ?? basename(here)

export const read = (folder = here) =>
  existsSync(join(folder, FILE)) ? readFileSync(join(folder, FILE), 'utf8') : ''
export const save = (settings: Settings) => writeFileSync(join(here, FILE), write(settings))

/** Makes the file if there is none, and adds the lines that an older one lacks */
export const settingsHere = (): Settings => {
  const taken = git('worktree', 'list', '--porcelain')
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length))
    .filter((path) => path !== here)
    .map((folder) => blockOf(read(folder)))
  const file = read()
  const block = blockOf(file) ?? pickBlock(name, new Set(taken.filter((n) => n !== undefined)))
  const settings = { ...settingsFor(name, block), ...parse(file) }
  save(settings)
  return settings
}
