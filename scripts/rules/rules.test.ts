// Each rule is broken once on purpose. A rule that lets its own example through protects nobody
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'

import { afterEach, describe, expect, test } from 'vitest'

import { guarded, read } from '../guarded/guarded.ts'
import { lab, own, workflows } from './lab.ts'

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
        'packages/features/budgets/tsconfig.json': own('../../tsconfig.json', {
          lib: ['es2024', 'dom'],
        }),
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

describe('nothing in the packages escapes the check of types', () => {
  const WRONG = "export const a: number = 'a'\n"
  const BROWSER = { lib: ['es2024', 'dom'] }
  const check = (files: Record<string, string>) => {
    const made = trial(files)
    const [command, args] = CHECKS.types
    return { ...made, ...made.run(command, [...args]) }
  }

  test.each<[string, string[], Record<string, string>]>([
    [
      'a file that no tsconfig.json names',
      [
        'packages/later/deep/a.ts: no tsconfig.json',
        'packages/half/a.ts: no tsconfig.json',
        'packages/parts/encryption/.fixtures/value.ts: no tsconfig.json',
        'packages/parts/encryption/.probe.test.ts: no tsconfig.json',
      ],
      {
        'packages/later/deep/a.ts': WRONG,
        // It is imported, but not named
        'packages/half/a.ts': 'export const a = 1\n',
        'packages/half/b.ts': "export { a } from './a.ts'\n",
        'packages/half/tsconfig.json': own('../tsconfig.json', {}, ['b.ts']),
        'packages/parts/encryption/.fixtures/value.ts': WRONG,
        'packages/parts/encryption/.probe.test.ts': WRONG,
      },
    ],
    [
      'a tsconfig.json that loosens a setting',
      [
        'packages/blind/tsconfig.json: “noCheck” differs',
        'packages/loose/tsconfig.json: “noUncheckedIndexedAccess” differs',
        'packages/alone/tsconfig.json: “noEmit” differs',
      ],
      {
        'packages/blind/a.ts': WRONG,
        'packages/blind/tsconfig.json': own('../tsconfig.json', { noCheck: true }),
        'packages/loose/a.ts': 'export const a = (all: string[]): string => all[0]\n',
        'packages/loose/tsconfig.json': own('../tsconfig.json', {
          noUncheckedIndexedAccess: false,
        }),
        'packages/alone/a.ts': 'export const a = 1\n',
        'packages/alone/tsconfig.json':
          '{ "compilerOptions": { "lib": ["es2024"], "types": [] }, "include": ["."] }',
      },
    ],
    [
      'declarations of our own, which tsc does not check',
      ['a.d.ts: write it as a .ts file', 'b.d.mts: write it as a .ts file', '\nc.d.ts: write it'],
      {
        'c.d.ts': 'export type C = NotDefinedHere\n',
        'packages/parts/encryption/c.ts': "export type { C } from '../../../c.d.ts'\n",
        'packages/parts/encryption/a.d.ts': 'export type A = NotDefinedHere\n',
        'packages/parts/encryption/b.d.mts': 'export type B = NotDefinedHere\n',
      },
    ],
    [
      'a Vue file, which tsc cannot read',
      ['packages/design/A.vue: tsc cannot check it'],
      { 'packages/design/A.vue': '<template>\n  <p>A</p>\n</template>\n' },
    ],
    [
      'a comment that switches the check off',
      ['sync/a.ts: @ts-nocheck', 'sync/b.ts: @ts-ignore', 'sync/c.ts: @ts-nocheck'],
      {
        'packages/parts/sync/c.ts': `// @TS-NOCHECK\n${WRONG}`,
        'packages/parts/sync/a.ts': `// @ts-nocheck\n${WRONG}`,
        'packages/parts/sync/b.ts': `// @ts-ignore\n${WRONG}`,
      },
    ],
    [
      'roles that only the server names',
      ['packages/roles/a.ts: packages/tsconfig.json has to name it'],
      {
        'packages/roles/a.ts': 'export const a = process.platform\n',
        'packages/tsconfig.json': readFileSync('packages/tsconfig.json', 'utf8').replace(
          ', "roles"',
          '',
        ),
        'packages/server/tsconfig.json': own('../tsconfig.json', { types: ['node'] }, [
          '.',
          '../roles',
        ]),
      },
    ],
    [
      'a wrong type in code for the browser and in its test',
      ['sync/a.ts(1,14): error TS2322', 'sync/a.test.ts(3,14): error TS2322'],
      {
        'packages/parts/sync/a.ts': `${WRONG}export const page = (): Document => document\n`,
        'packages/parts/sync/a.test.ts':
          "import { page } from './a.ts'\n\nexport const b: number = page()\n",
      },
    ],
    [
      'code for the browser that leaves open which timer it gives back',
      ['sync/a.ts(1,21): error TS9007', 'sync/b.ts: write “number”', 'sync/c.ts: write “number”'],
      {
        'packages/parts/sync/a.ts': 'export const wait = () => setTimeout(() => {}, 1)\n',
        'packages/parts/sync/a.test.ts':
          "import { expectTypeOf } from 'vitest'\n\nimport type { wait } from './a.ts'\n\nexpectTypeOf<typeof wait>().returns.toEqualTypeOf<NodeJS.Timeout>()\n",
        'packages/parts/sync/b.ts':
          'export const wait = (): ReturnType<typeof setTimeout> => setTimeout(() => {}, 1)\n',
        'packages/parts/sync/c.ts':
          'export type Timer = ReturnType<typeof /* browser */ globalThis.setInterval>\n',
      },
    ],
    [
      'a browser in the scripts',
      ["scripts/a.ts(1,18): error TS2584: Cannot find name 'document'"],
      { 'scripts/a.ts': 'export const a = document\n' },
    ],
  ])('refused: %s', (_, says, files) => {
    const result = check(files)
    expect(result.taken).toBe(false)
    for (const one of says) expect(result.says).toContain(one)
  })

  test('nothing is written, whatever a tsconfig.json asks for', () => {
    const { run } = check({
      'packages/alone/a.ts': 'export const a = 1\n',
      'packages/alone/tsconfig.json':
        '{ "compilerOptions": { "lib": ["es2024"], "types": [], "incremental": true }, "include": ["."] }',
    })
    expect(run('ls', ['packages/alone']).says.trim().split('\n')).toEqual(['a.ts', 'tsconfig.json'])
  })

  test('taken: runtime checks, local timers and ordinary text in browser code', () => {
    const result = check({
      'packages/parts/sync/clock.ts': `
        interface Clock { setTimeout: (delay: number) => string }
        export const ready = (clock: Partial<Clock>): boolean =>
          typeof clock.setTimeout === 'function' && typeof setInterval === 'function'
        const clock: Clock = { setTimeout: String }
        export type Callback = typeof clock.setTimeout
        declare const other: Window
        export type Other = typeof other.setInterval
        export function label(setTimeout: () => string): string {
          const local: typeof setTimeout = setTimeout
          return local()
        }
        function example() {
          function setInterval() { return 'local' }
          const local: typeof setInterval = setInterval
          return local()
        }
        // typeof window.setTimeout
        export const note = 'typeof setInterval'
      `,
    })
    expect(result.says.trim()).toBe('')
    expect(result.taken).toBe(true)
  })

  test('taken: a project with explicit files and an empty include', () => {
    const result = check({
      'packages/later/tsconfig.json':
        '{"extends":"../tsconfig.json","files":["actual.ts"],"include":[]}',
      'packages/later/actual.ts': 'export const value: number = 1\n',
    })
    expect(result.taken).toBe(true)
  })

  test('taken: a line break in a file name', () => {
    const result = check({ 'packages/parts/sync/one\ntwo.ts': 'export const value = 1\n' })
    expect(result.taken).toBe(true)
  })

  test('a missing root gives an incomplete list, even when tsc finishes', () => {
    const result = check({
      'packages/later/tsconfig.json':
        '{"extends":"../tsconfig.json","files":["missing.ts"],"include":["."]}',
      'packages/later/actual.ts': 'export const value = 1\n',
    })
    expect(result.taken).toBe(false)
    expect(result.says).toContain('TS6053')
    expect(result.says).toContain('incomplete file list')
    expect(result.says).not.toContain('tsc broke off')
  })

  test('taken: a test in Node of code for the browser, and a file of ours called lib.dom.ts', () => {
    expect(
      check({
        'packages/core/lib.dom.ts': 'export const a = 1\n',
        'packages/parts/sync/tsconfig.json': own('../../tsconfig.json', BROWSER),
        'packages/parts/sync/a.ts':
          '// A word about @ts-ignore\nexport const title = (): string => document.title\nexport const text = "// @ts-ignore"\nexport const wait = (): number => setTimeout(() => {}, 1)\n',
        'packages/parts/sync/a.test.ts':
          "import { expectTypeOf } from 'vitest'\n\nimport type { title } from './a.ts'\n\nexpectTypeOf<typeof title>().returns.toEqualTypeOf<string>()\nexport const a = process.platform\n",
      }),
    ).toMatchObject({ taken: true })
  })

  test('the core, the features and the roles get only the language', () => {
    const { compilerOptions } = JSON.parse(
      trial().run('tsc', ['-p', 'packages', '--showConfig']).says,
    )
    expect(compilerOptions).toMatchObject({ lib: ['es2024'], types: [] })
  })

  // A tsc that behaves like the real one, except for one call
  const broken = (when: string, then: string) => {
    const { run } = trial({
      'packages/parts/sync/a.ts':
        'export const wait = (): number => setTimeout(() => {}, 1)\nexport const a = 1\n',
      'packages/parts/sync/z.test.ts':
        "import { wait } from './a.ts'\n\nexport const z: string = wait()\n",
      'bin/tsc': `#!/bin/sh\ncase "$*" in ${when}) ${then} ;; esac\nexec node_modules/.bin/tsc "$@"\n`,
    })
    run('chmod', ['+x', 'bin/tsc'])
    return run('sh', ['-c', 'PATH="$PWD/bin:$PATH" exec node scripts/types/check.ts'])
  }
  const TESTS = '*types/tests*--listFiles*'
  const FIRST = 'node_modules/.bin/tsc "$@" | head -1;'

  test('an incomplete file list fails even if tsc reports success', () => {
    const result = broken(TESTS, 'echo "$PWD/packages/parts/sync/z.test.ts"; exit 0')
    expect(result.taken).toBe(false)
    expect(result.says).toContain('tests/tsconfig.json: incomplete file list')
  })

  test.each([
    ['a signal', TESTS, `${FIRST} kill -TERM $$`, 'tests/tsconfig.json: tsc broke off (SIGTERM)'],
    ['a crash', TESTS, `${FIRST} exit 1`, 'tests/tsconfig.json: tsc broke off (1)'],
    [
      'a signal after all was said',
      TESTS,
      'node_modules/.bin/tsc "$@"; kill -TERM $$',
      'tests/tsconfig.json: tsc broke off (SIGTERM)',
    ],
    ['no word', '*tsconfig.base.json*', 'exit 3', 'tsconfig.base.json: tsc broke off (3)'],
  ])('refused: tsc ends early, with %s', (_, when, then, says) => {
    const result = broken(when, then)
    expect(result.taken).toBe(false)
    expect(result.says).toContain(says)
  })

  test.each([true, false])(
    'without tsc it says what to do (dependencies installed: %s)',
    (installed) => {
      const { run } = trial()
      if (!installed) expect(run('unlink', ['node_modules']).taken).toBe(true)
      const result = run('sh', [
        '-c',
        `PATH=/usr/bin:/bin "${process.execPath}" scripts/types/check.ts`,
      ])
      expect(result.taken).toBe(false)
      expect(result.says).toContain('pnpm install')
    },
  )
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
