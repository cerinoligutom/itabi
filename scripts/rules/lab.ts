// A small copy of the repository in a temporary folder, where a rule can be broken on purpose
import '../git/by-folder.ts'
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const HOME = resolve(import.meta.dirname, '../..')
export const workflows = (folder = '.github/workflows') =>
  readdirSync(folder)
    .filter((name) => /\.ya?ml$/i.test(name))
    .map((name) => join(folder, name))

export const CONFIG = [
  '.dependency-cruiser.cjs',
  '.gitignore',
  '.jscpd.json',
  '.oxfmtrc.json',
  '.oxlintrc.json',
  'commitlint.config.mjs',
  'eslint.config.mjs',
  'package.json',
  'packages/core',
  'packages/parts/encryption',
  'packages/tsconfig.json',
  'scripts/git',
  'scripts/tsconfig.json',
  'scripts/types',
  'tsconfig.base.json',
]

export const own = (base: string, options: object, include = ['.']) =>
  JSON.stringify({ extends: base, compilerOptions: options, include })

/** What every trial starts from. It breaks no rule */
const BASE = {
  'apps/web/components/Months.vue':
    '<script setup lang="ts">\nconst months = [{ id: 1 }]\n</script>\n\n<template>\n  <p v-for="month in months" :key="month.id">{{ month.id }}</p>\n</template>\n',
  'packages/features/budgets/feature.ts':
    "import { rule } from './rules.ts'\n\nexport const budgets = rule\n",
  'packages/features/budgets/rules.ts': 'export const rule = 1\n',
  'packages/features/reports/feature.ts':
    "import { budgets } from '../budgets/feature.ts'\n\nexport const reports = budgets\n",
  'packages/parts/sync/index.ts': 'export const sync = 1\n',
  'packages/parts/sync/tsconfig.json': own('../../tsconfig.json', { lib: ['es2024', 'dom'] }),
  'packages/roles/index.ts': 'export const roles = 1\n',
  'packages/server/tsconfig.json': own('../tsconfig.json', { types: ['node'] }),
  'packages/server/services/index.ts': 'export const send = async () => 1\n',
  'packages/server/services/posthog.ts': 'export const posthog = 1\n',
}

export const lab = (files: Record<string, string> = {}) => {
  const folder = mkdtempSync(join(tmpdir(), 'itabi-rules-'))
  const put = (all: Record<string, string>) => {
    for (const [path, text] of Object.entries(all)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true })
      writeFileSync(join(folder, path), text)
    }
  }
  for (const path of CONFIG) cpSync(join(HOME, path), join(folder, path), { recursive: true })
  symlinkSync(join(HOME, 'node_modules'), join(folder, 'node_modules'))
  put({ ...BASE, ...files })

  const run = (command: string, args: string[], input?: string) => {
    const { status, stdout, stderr } = spawnSync(command, args, {
      cwd: folder,
      input,
      encoding: 'utf8',
      env: {
        ...process.env,
        NO_COLOR: '1',
        PATH: `${join(HOME, 'node_modules/.bin')}:${process.env.PATH}`,
      },
    })
    return { taken: status === 0, says: `${stdout}\n${stderr}` }
  }
  // The check of types asks git which files there are
  run('git', ['init', '-q'])
  return { put, run, close: () => rmSync(folder, { recursive: true, force: true }) }
}
