// Each rule is broken once on purpose. A rule that lets its own example through protects nobody
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'

import { afterEach, describe, expect, test } from 'vitest'

import { guarded, read } from '../guarded/guarded.ts'
import { lab, workflows } from './lab.ts'

let open: ReturnType<typeof lab>[] = []
const trial = (files?: Record<string, string>) => {
  const made = lab(files)
  open.push(made)
  return made
}
afterEach(() => {
  for (const made of open) made.close()
  open = []
})

const CHECKS = {
  lint: ['oxlint', ['apps', 'packages']],
  templates: ['eslint', ['apps/web/**/*.vue']],
  types: ['node', ['scripts/types/check.ts']],
  boundaries: ['depcruise', ['apps', 'packages']],
} as const

describe('code that is fine goes through', () => {
  test.each(Object.entries(CHECKS))('%s', (_, [command, args]) => {
    expect(trial().run(command, [...args])).toMatchObject({ taken: true })
  })
})

describe('code that breaks a rule is refused', () => {
  test.each<[string, keyof typeof CHECKS, string, Record<string, string>]>([
    [
      'a promise that nobody waits for',
      'lint',
      'no-floating-promises',
      {
        'packages/server/a.ts':
          "import { send } from './services/index.ts'\n\nexport const a = () => {\n  send()\n}\n",
      },
    ],
    [
      '“any” in a Vue file',
      'lint',
      'no-explicit-any',
      {
        'apps/web/components/A.vue':
          '<script setup lang="ts">\nconst a: any = 1\n</script>\n\n<template>\n  <p>{{ a }}</p>\n</template>\n',
      },
    ],
    [
      'a Vue list without a key',
      'templates',
      'require-v-for-key',
      { 'apps/web/components/A.vue': '<template>\n  <p v-for="n in 3">{{ n }}</p>\n</template>\n' },
    ],
    [
      'the core uses Node',
      'types',
      "Cannot find name 'process'",
      { 'packages/core/a.ts': 'export const a = process.env\n' },
    ],
    [
      'a feature uses the browser',
      'types',
      "Cannot find name 'window'",
      { 'packages/features/budgets/a.ts': 'export const a = window\n' },
    ],
    [
      'an import brings all of Node into the core',
      'types',
      'packages/tsconfig.json does not ask for the types of Node',
      { 'packages/core/a.ts': '/// <reference types="node" />\n\nexport const a = process.env\n' },
    ],
    [
      'a feature gives itself the browser',
      'types',
      "packages/features/budgets/a.ts(1,18): error TS2304: Cannot find name 'window'",
      {
        'packages/features/budgets/a.ts': 'export const a = window\n',
        'packages/features/budgets/tsconfig.json':
          '{ "extends": "../../tsconfig.json", "compilerOptions": { "lib": ["es2024", "dom"] }, "include": ["."] }',
      },
    ],
    [
      'a wrong type in a part',
      'types',
      'packages/parts/sync/a.ts(1,14): error TS2322',
      { 'packages/parts/sync/a.ts': "export const a: number = 'a'\n" },
    ],
    [
      'a part for the browser uses Node',
      'types',
      "packages/parts/encryption/a.ts(1,18): error TS2591: Cannot find name 'process'",
      { 'packages/parts/encryption/a.ts': 'export const a = process.env\n' },
    ],
    [
      'the server uses the browser',
      'types',
      "packages/server/a.ts(1,18): error TS2304: Cannot find name 'window'",
      { 'packages/server/a.ts': 'export const a = window\n' },
    ],
    [
      'the preview of a locked entry promises the entry',
      'types',
      'packages/parts/encryption/encryption.test.ts(',
      {
        'packages/parts/encryption/index.ts': readFileSync(
          'packages/parts/encryption/index.ts',
          'utf8',
        ).replace('type Preview = ', 'type Preview = { readonly entry?: Entry } & '),
      },
    ],
    [
      'a new package that nobody thought of',
      'types',
      'packages/later/deep: no tsconfig.json covers its types',
      { 'packages/later/deep/a.ts': 'export const a = 1\n' },
    ],
    [
      'a package that leaves out a file of its own',
      'types',
      'packages/later: no tsconfig.json covers its types',
      {
        'packages/later/a.ts': 'export const a = 1\n',
        'packages/later/b.ts': "export { a } from './a.ts'\n",
        'packages/later/tsconfig.json': '{ "extends": "../tsconfig.json", "include": ["b.ts"] }',
      },
    ],
    [
      'the core imports from Node',
      'boundaries',
      'plain-core-and-features',
      { 'packages/core/a.ts': "import { join } from 'node:path'\n\nexport const a = join('a')\n" },
    ],
    [
      'the core knows a feature',
      'boundaries',
      'core-stands-alone',
      { 'packages/core/a.ts': "export { budgets } from '../features/budgets/feature.ts'\n" },
    ],
    [
      'a feature draws a screen',
      'boundaries',
      'no-screens-in-core-and-features',
      { 'packages/features/budgets/a.ts': "export { ref } from 'vue'\n" },
    ],
    [
      'a feature reaches past the door of another one',
      'boundaries',
      'features-stay-apart',
      { 'packages/features/reports/a.ts': "export { rule } from '../budgets/rules.ts'\n" },
    ],
    [
      'the same, for a type only',
      'boundaries',
      'features-stay-apart',
      {
        'packages/features/reports/a.ts':
          "import type { rule } from '../budgets/rules.ts'\n\nexport type A = typeof rule\n",
      },
    ],
    [
      'a package uses an app',
      'boundaries',
      'apps-are-on-top',
      {
        'apps/web/a.ts': 'export const a = 1\n',
        'packages/roles/a.ts': "export { a } from '../../apps/web/a.ts'\n",
      },
    ],
    [
      'roles are taken from Better Auth',
      'boundaries',
      'roles-are-ours',
      { 'packages/server/a.ts': "export { admin } from 'better-auth/plugins/admin'\n" },
    ],
    [
      'React Native is used in a feature, also before it is installed',
      'boundaries',
      'no-screens-in-core-and-features',
      { 'packages/features/budgets/a.ts': "export { View } from 'react-native'\n" },
    ],
    [
      'an outside service is used past its door',
      'boundaries',
      'one-door-to-services',
      { 'packages/server/a.ts': "export { posthog } from './services/posthog.ts'\n" },
    ],
  ])('%s', (_, check, says, files) => {
    const [command, args] = CHECKS[check]
    const result = trial(files).run(command, [...args])
    expect(result.taken).toBe(false)
    expect(result.says).toContain(says)
  })
})

describe('commit messages and titles', () => {
  test.each([
    'feat(budgets): add a yearly budget',
    'fix(web): keep the page in the address',
    'feat(core)!: change the form of an entry',
    'perf(sync): send entries in batches',
    'chore(deps): update vue',
  ])('taken: %s', (message) => {
    expect(trial().run('commitlint', [], message).taken).toBe(true)
  })
  test.each([
    'update stuff',
    'feat: add a budget',
    'feat(nothing): add a budget',
    'Feat(budgets): add a budget',
    'feat(budgets) add a budget',
  ])('refused: %s', (message) => {
    expect(trial().run('commitlint', [], message).taken).toBe(false)
  })
})

describe('copied code', () => {
  const body = (
    name: string,
  ) => `export function ${name}(entries: { day: string; minor: number; category: string }[], from: string, to: string) {
  const totals = new Map<string, number>()
  for (const entry of entries) {
    if (entry.day < from || entry.day > to) continue
    const month = entry.day.slice(0, 7)
    totals.set(month + entry.category, (totals.get(month + entry.category) ?? 0) + entry.minor)
  }
  return [...totals].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, minor]) => ({ key, minor }))
}
`
  const copies = JSON.parse(readFileSync('package.json', 'utf8'))
    .scripts.copies.split(' ')
    .filter((word: string) => word !== 'scripts')

  test('a new copy is refused, an old one does not block anybody', () => {
    const { put, run } = trial({ 'packages/features/budgets/months.ts': body('monthly') })
    const commit = () => {
      run('git', ['add', '-A'])
      run('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-qm', 'a'])
    }
    const main = () => run('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'])
    run('git', ['init', '-q'])
    commit()
    main()
    expect(run(copies[0], copies.slice(1)).taken).toBe(true)

    put({ 'packages/features/reports/months.ts': body('perMonth') })
    commit()
    expect(run(copies[0], copies.slice(1)).taken).toBe(false)

    main()
    put({ 'packages/features/reports/b.ts': 'export const b = 1\n' })
    commit()
    expect(run(copies[0], copies.slice(1)).taken).toBe(true)
  })
})

describe('the rules stay switched on', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))

  test('pnpm types runs the check that the examples above run', () => {
    expect(scripts.types).toBe(CHECKS.types.flat().join(' '))
  })

  test('pnpm check runs every step', () => {
    for (const step of ['format:check', 'lint', 'types', 'boundaries', 'copies', 'test', 'rules']) {
      expect(scripts.check.split(' && ')).toContain(`pnpm ${step}`)
      expect(scripts).toHaveProperty(step)
    }
  })

  const files = globSync('**/{AGENTS,CLAUDE,CLAUDE.local}.md', {
    exclude: (path) => basename(String(path)) === 'node_modules',
  })

  test('every agent reads the same rules', () => {
    // Claude Code reads AGENTS.md by itself only where there is no CLAUDE.md
    expect(files.filter((path) => basename(path) !== 'AGENTS.md')).toEqual([])
    expect(existsSync('AGENTS.md')).toBe(true)
  })

  test('nothing on GitHub signs off by itself', () => {
    const flows = workflows()
    expect(flows.length).toBeGreaterThan(0)
    expect(flows.filter((path) => readFileSync(path, 'utf8').includes('second-model'))).toEqual([])
  })

  test('what the rules call guarded waits for the owner on GitHub', () => {
    const rules =
      readFileSync('AGENTS.md', 'utf8').split('## Guarded folders')[1]?.split('\n## ')[0] ?? ''
    const named = [...rules.matchAll(/`([^`]+)`/g)].map(([, path]) => path ?? '')
    expect(named.length).toBeGreaterThan(8)
    expect(guarded(read(readFileSync('.github/guarded.txt', 'utf8')), named)).toEqual(named)
  })

  test('the rules stay short enough to be read', () => {
    // Codex stops reading at 32 KiB, over all the files on the way down
    expect(files.reduce((sum, path) => sum + statSync(path).size, 0)).toBeLessThan(32 * 1024)
    expect(readFileSync('AGENTS.md', 'utf8').split('\n').length).toBeLessThan(200)
  })
})
