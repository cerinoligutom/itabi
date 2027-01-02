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
  // The clean type run also exercises the valid browser examples below.
  test.each(Object.entries(CHECKS).filter(([name]) => name !== 'types'))(
    '%s',
    (_, [command, args]) => {
      // The server may take the fingerprint
      const fine = "export { fingerprint } from '../parts/encryption/fingerprint.ts'\n"
      expect(trial({ 'packages/server/a.ts': fine }).run(command, [...args])).toMatchObject({
        taken: true,
      })
    },
  )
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
    [
      'the server takes the code that unlocks entries',
      'boundaries',
      'server-cannot-unlock',
      { 'packages/server/a.ts': "export { forWeb } from '../parts/encryption/index.ts'\n" },
    ],
    [
      'the same, only once it runs',
      'boundaries',
      'server-cannot-unlock',
      { 'packages/server/a.ts': "export const a = () => import('../parts/encryption/index.ts')\n" },
    ],
    [
      'the same, by way of another part',
      'boundaries',
      'server-cannot-unlock',
      {
        'packages/parts/sync/a.ts': "export { forWeb } from '../encryption/index.ts'\n",
        'packages/server/a.ts': "export { forWeb } from '../parts/sync/a.ts'\n",
      },
    ],
    [
      'the same, by way of a second file with the name of the one that is allowed',
      'boundaries',
      'server-cannot-unlock',
      {
        'packages/parts/encryption/a/fingerprint.ts': "export { forWeb } from '../index.ts'\n",
        'packages/server/a.ts': "export { forWeb } from '../parts/encryption/a/fingerprint.ts'\n",
      },
    ],
    [
      'the server takes the library that unlocks',
      'boundaries',
      'one-door-to-locks',
      { 'packages/server/a.ts': "export { default } from 'libsodium-wrappers-sumo'\n" },
    ],
    [
      'the same, by way of another part that takes it',
      'boundaries',
      'one-door-to-locks',
      {
        'packages/parts/sync/a.ts': "export { default } from 'libsodium-wrappers-sumo'\n",
        'packages/server/a.ts': "export { default } from '../parts/sync/a.ts'\n",
      },
    ],
    [
      'the same, by way of a hidden folder',
      'boundaries',
      'one-door-to-locks',
      {
        '.hidden/a.ts': "export { default } from 'libsodium-wrappers-sumo'\n",
        'packages/server/a.ts': "export { default } from '../../.hidden/a.ts'\n",
      },
    ],
    [
      'the same, by way of a test, which may take it',
      'boundaries',
      'no-tests-in-code',
      {
        'packages/server/a.test.ts': "export { default } from 'libsodium-wrappers-sumo'\n",
        'packages/server/a.ts': "export { default } from './a.test.ts'\n",
      },
    ],
  ])('%s', (_, check, says, files) => {
    const [command, args] = CHECKS[check]
    const result = trial(files).run(command, [...args])
    expect(result.taken).toBe(false)
    expect(result.says).toContain(says)
  })
})

describe('an ordinary name does not get past a rule', () => {
  const LIBRARY = "export { default } from 'libsodium-wrappers-sumo'\n"
  // One lab for all. Each file has to be refused by its own rule
  const names: [string, string, string, Record<string, string>?][] = [
    [
      'one-door-to-locks',
      '.build/node_modules.ts',
      LIBRARY,
      { 'packages/server/b.ts': "export { default } from '../../.build/node_modules.ts'\n" },
    ],
    [
      'no-tests-in-code',
      '.build/a/node_modules.ts',
      "export { default } from '../../packages/server/c.test.ts'\n",
      {
        'packages/server/c.ts': "export { default } from '../../.build/a/node_modules.ts'\n",
        'packages/server/c.test.ts': LIBRARY,
      },
    ],
    ['one-door-to-locks', 'packages/server/old_node_modules/a.ts', LIBRARY],
    ['one-door-to-locks', 'packages/server/d.ts', "export { default } from 'sodium-native'\n"],
    [
      'server-cannot-unlock',
      'apps/web/server/a.ts',
      "export { forWeb } from '../../../packages/parts/encryption/index.ts'\n",
    ],
    [
      'features-stay-apart',
      'packages/features/reports/b.ts',
      "export { a } from '../budgets/inner/feature.ts'\n",
      { 'packages/features/budgets/inner/feature.ts': 'export const a = 1\n' },
    ],
    [
      'features-stay-apart',
      'packages/features/shared.ts',
      "export { rule } from './budgets/rules.ts'\n",
    ],
    [
      'core-stands-alone',
      'packages/core/a.ts',
      "export { a } from '../../scripts/a.ts'\n",
      { 'scripts/a.ts': 'export const a = 1\n' },
    ],
    [
      'core-stands-alone',
      'packages/core/b.ts',
      "export { a } from '../../.build/a.ts'\n",
      { '.build/a.ts': 'export const a = 1\n' },
    ],
    ...['@react-native/assets', '@vueuse/core', 'reka-ui'].map(
      (name, at): (typeof names)[number] => [
        'no-screens-in-core-and-features',
        `packages/features/budgets/screen-${at}.ts`,
        `export * from '${name}'\n`,
      ],
    ),
    ['roles-are-ours', 'packages/server/e.ts', "export { admin } from 'better-auth/plugins'\n"],
  ]

  test('each is refused by the rule it breaks', () => {
    const files = names.flatMap(([, path, text, more]) => [
      [path, text],
      ...Object.entries(more ?? {}),
    ])
    const [command, args] = CHECKS.boundaries
    const { says } = trial(Object.fromEntries(files)).run(command, [...args])
    for (const [rule, path] of names) expect.soft(says).toContain(`${rule}: ${path} →`)
  })
})

describe('nothing in the packages escapes the check of types', () => {
  const WRONG = "export const a: number = 'a'\n"
  const BROWSER = { lib: ['es2024', 'dom'] }
  // One lab for independent mistakes. Each must produce its own diagnostic.
  const mistakes: [string, string[], Record<string, string>][] = [
    [
      'the core uses Node',
      ["packages/core/a.ts(1,18): error TS2591: Cannot find name 'process'"],
      { 'packages/core/a.ts': 'export const a = process.env\n' },
    ],
    [
      'a feature uses the browser',
      ["packages/features/reports/window.ts(1,18): error TS2304: Cannot find name 'window'"],
      { 'packages/features/reports/window.ts': 'export const a = window\n' },
    ],
    [
      'a feature gives itself the browser',
      ["packages/features/budgets/a.ts(1,18): error TS2304: Cannot find name 'window'"],
      {
        'packages/features/budgets/a.ts': 'export const a = window\n',
        'packages/features/budgets/tsconfig.json': own('../../tsconfig.json', {
          lib: ['es2024', 'dom'],
        }),
      },
    ],
    [
      'a wrong type in a part',
      ['packages/parts/sync/wrong.ts(1,14): error TS2322'],
      { 'packages/parts/sync/wrong.ts': "export const a: number = 'a'\n" },
    ],
    [
      'a part for the browser uses Node',
      ["packages/parts/encryption/process.ts(1,18): error TS2591: Cannot find name 'process'"],
      { 'packages/parts/encryption/process.ts': 'export const a = process.env\n' },
    ],
    [
      'the server uses the browser',
      ["packages/server/a.ts(1,18): error TS2304: Cannot find name 'window'"],
      { 'packages/server/a.ts': 'export const a = window\n' },
    ],
    [
      'the preview of a locked entry promises the entry',
      ['packages/parts/encryption/encryption.test.ts('],
      {
        'packages/parts/encryption/index.ts': readFileSync(
          'packages/parts/encryption/index.ts',
          'utf8',
        ).replace('type Preview = ', 'type Preview = { readonly entry?: Entry } & '),
      },
    ],
    [
      'the file that the server may use hands on the library that unlocks',
      ['packages/parts/encryption/fingerprint.test.ts('],
      {
        'packages/parts/encryption/fingerprint.ts': `${readFileSync(
          'packages/parts/encryption/fingerprint.ts',
          'utf8',
        )}\nexport { default as helper } from 'libsodium-wrappers-sumo'\n`,
      },
    ],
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
      ['sync/off-a.ts: @ts-nocheck', 'sync/off-b.ts: @ts-ignore', 'sync/off-c.ts: @ts-nocheck'],
      {
        'packages/parts/sync/off-c.ts': `// @TS-NOCHECK\n${WRONG}`,
        'packages/parts/sync/off-a.ts': `// @ts-nocheck\n${WRONG}`,
        'packages/parts/sync/off-b.ts': `// @ts-ignore\n${WRONG}`,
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
      ['sync/page.ts(1,14): error TS2322', 'sync/page.test.ts(3,14): error TS2322'],
      {
        'packages/parts/sync/page.ts': `${WRONG}export const page = (): Document => document\n`,
        'packages/parts/sync/page.test.ts':
          "import { page } from './page.ts'\n\nexport const b: number = page()\n",
      },
    ],
    [
      'code for the browser that leaves open which timer it gives back',
      [
        'sync/a.ts: exported types differ',
        'sync/b.ts: Node overloads setTimeout',
        'sync/c.ts: Node overloads setInterval',
        'sync/alias.ts: Node overloads setTimeout',
        'sync/cancel.ts: Node overloads clearTimeout',
        'sync/stop.ts: Node overloads clearInterval',
      ],
      {
        'packages/parts/sync/a.ts': 'export const wait = () => setTimeout(() => {}, 1)\n',
        'packages/parts/sync/a.test.ts':
          "import { expectTypeOf } from 'vitest'\n\nimport type { wait } from './a.ts'\n\nexpectTypeOf<typeof wait>().returns.toEqualTypeOf<NodeJS.Timeout>()\n",
        'packages/parts/sync/stop.ts': 'export type Stop = typeof clearInterval\n',
        'packages/parts/sync/cancel.ts': 'export const cancel = clearTimeout\n',
        'packages/parts/sync/alias.ts': 'export const schedule = setTimeout\n',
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
    [
      'a missing root',
      ['TS6053', 'missing.ts', 'later/tsconfig.json: incomplete file list'],
      {
        'packages/later/tsconfig.json':
          '{"extends":"../tsconfig.json","files":["missing.ts"],"include":["actual.ts"]}',
        'packages/later/actual.ts': 'export const value = 1\n',
      },
    ],
    [
      'a project asks to write incremental build information',
      ['packages/write/tsconfig.json: “incremental” differs'],
      {
        'packages/write/a.ts': 'export const a = 1\n',
        'packages/write/tsconfig.json':
          '{ "compilerOptions": { "lib": ["es2024"], "types": [], "incremental": true }, "include": ["."] }',
      },
    ],
    [
      'a broken config, an empty project and default browser libraries',
      [
        'TS18003',
        'packages/empty/tsconfig.json',
        'packages/bad/tsconfig.json(1,2): error TS1005',
        'packages/default/tsconfig.json: without “lib”',
      ],
      {
        'packages/empty/tsconfig.json': own('../tsconfig.json', {}),
        'packages/bad/tsconfig.json': '{',
        'packages/default/tsconfig.json': own('../../tsconfig.base.json', { types: [] }),
        'packages/default/a.ts': 'export const page = document',
      },
    ],
  ]

  test('each mistake is reported even with unreadable projects', () => {
    const files = mistakes.flatMap(([, , files]) => Object.entries(files))
    expect(Object.keys(Object.fromEntries(files))).toHaveLength(files.length)
    const { run } = trial(Object.fromEntries(files))
    const result = run(CHECKS.types[0], [...CHECKS.types[1]])
    expect(run('ls', ['packages/write']).says.trim().split('\n')).toEqual(['a.ts', 'tsconfig.json'])
    expect(result.taken).toBe(false)
    for (const [name, messages] of mistakes)
      for (const message of messages) expect.soft(result.says, name).toContain(message)
  })

  // Both references would mask errors in the first lab. Require each diagnostic here.
  test('references bring Node and the browser into the core', () => {
    const result = trial({
      'packages/core/a.ts': '/// <reference types="node" />\n\nexport const a = process.env\n',
      'packages/core/b.ts': '/// <reference lib="dom" />\nexport const b = window\n',
    }).run(CHECKS.types[0], [...CHECKS.types[1]])
    expect(result.taken).toBe(false)
    expect(result.says).toContain('packages/tsconfig.json does not ask for the types of Node')
    expect(result.says).toContain('packages/tsconfig.json does not ask for the types of a browser')
  })

  test('taken without pnpm: browser zod, local timers, explicit files and tests in Node', () => {
    const { run } = trial({
      'packages/parts/sync/state.ts': `
        export type State = 'sending' | 'waiting' | 'done'
        export const start: State = 'sending'
      `,
      'packages/parts/sync/answer.ts': `
        import { z } from 'zod'
        import type { State } from './state.ts'
        export const status = z.object({ state: z.enum(['waiting', 'sending']) })
        export const first = (s: State): boolean => s === 'done'
      `,
      'packages/parts/sync/options.ts': `
        export interface Options { readonly fetch?: typeof fetch }
        const get: typeof fetch = fetch
        export type Clone = typeof structuredClone
        export type Notify = typeof alert
      `,
      'packages/parts/sync/reply.ts': `
        import { z } from 'zod'
        export const reply = z.object({ count: z.number() })
        const request = z.object({ name: z.string() })
        export type Request = z.infer<typeof request>
      `,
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
      'packages/later/tsconfig.json':
        '{"extends":"../tsconfig.json","files":["actual.ts"],"include":[]}',
      'packages/later/actual.ts': 'export const value: number = 1\n',
      'packages/parts/sync/one\ntwo.ts': 'export const value = 1\n',
      'packages/core/lib.dom.ts': 'export const a = 1\n',
      'packages/parts/sync/tsconfig.json': own('../../tsconfig.json', BROWSER),
      'packages/parts/sync/a.ts':
        '// A word about @ts-ignore\nexport const title = (): string => document.title\nexport const text = "// @ts-ignore"\nexport const wait = (): number => setTimeout(() => {}, 1)\n',
      'packages/parts/sync/a.test.ts':
        "import { expectTypeOf } from 'vitest'\n\nimport type { title } from './a.ts'\n\nexpectTypeOf<typeof title>().returns.toEqualTypeOf<string>()\nexport const a = process.platform\n",
    })
    const result = run('sh', [
      '-c',
      `PATH=/usr/bin:/bin "${process.execPath}" ${CHECKS.types[1][0]}`,
    ])
    expect(result.says.trim()).toBe('')
    expect(result.taken).toBe(true)
  })

  test('a missing scripts project cannot pass silently', () => {
    const { run } = trial()
    expect(run('unlink', ['scripts/tsconfig.json']).taken).toBe(true)
    const result = run(CHECKS.types[0], [...CHECKS.types[1]])
    expect(result.taken).toBe(false)
    expect(result.says).toContain("TS5083: Cannot read file 'scripts/tsconfig.json'")
  })

  test('missing dependencies explain how to install TypeScript', () => {
    const { run } = trial()
    expect(run('unlink', ['node_modules']).taken).toBe(true)
    const result = run(CHECKS.types[0], [...CHECKS.types[1]])
    expect(result.taken).toBe(false)
    expect(result.says).toContain('pnpm install')
  })

  test('the core, the features and the roles get only the language', () => {
    const { compilerOptions } = JSON.parse(
      trial().run('tsc', ['-p', 'packages', '--showConfig']).says,
    )
    expect(compilerOptions).toMatchObject({ lib: ['es2024'], types: [] })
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
