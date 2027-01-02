// Starts tests that use git the way “git rebase -x” would, with the variables of a repository made for it.
// They run in a copy, and no command here inherits a variable of git. So even if by-folder.ts is missing or wrong,
// only what was made here can change, never the repository these tests belong to
import '../git/by-folder.ts'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import ts from 'typescript'
import { afterAll, beforeAll, expect, test } from 'vitest'

import { nameFor } from '../worktree/database.ts'
import { CONFIG } from './lab.ts'

const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'itabi-git-')))
const copy = join(home, 'copy')
const asked = join(home, 'asked')
const clean: NodeJS.ProcessEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  NO_COLOR: '1',
  PATH: `${join(home, 'bin')}:${process.env.PATH}`,
  TMPDIR: join(home, 'tmp'),
}
const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com']
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...who, '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: clean })

// A test that forgets the import, which the configurations have to make up for
const FORGETFUL = `import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'

test('a forgetful one', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'forgetful-'))
  const who = ['-c', 'user.name=a', '-c', 'user.email=a@example.com']
  execFileSync('git', ['init', '-q'], { cwd })
  execFileSync('git', [...who, 'commit', '-q', '--allow-empty', '-m', 'a'], { cwd })
})
`

beforeAll(() => {
  for (const folder of ['bin', 'tmp', 'copy']) mkdirSync(join(home, folder))
  // A Docker that only notes what it is asked, so that no container is made
  writeFileSync(join(home, 'bin/docker'), `#!/bin/sh\necho "$*" >> '${asked}'\nexit 1\n`, {
    mode: 0o755,
  })
  for (const path of new Set([...CONFIG, '.github', 'packages', 'scripts', 'vitest.config.ts']))
    cpSync(path, join(copy, path), {
      recursive: true,
      filter: (from) => !/(^|\/)(node_modules|\.env[^/]*)$/.test(from),
    })
  symlinkSync(resolve('node_modules'), join(copy, 'node_modules'))
  writeFileSync(join(copy, 'empty.config.ts'), 'export default {}\n')
  for (const folder of ['scripts/guarded', 'scripts/rules'])
    writeFileSync(join(copy, folder, 'forgetful.test.ts'), FORGETFUL)
  git(copy, 'init', '-q')
})
afterAll(() => rmSync(home, { recursive: true, force: true }))

/** A repository with a linked worktree in which something is staged, and the variables that lead there */
const madeUp = (name: string) => {
  const folder = join(home, name)
  const main = join(folder, 'main')
  const side = join(folder, 'side')
  mkdirSync(main, { recursive: true })
  git(main, 'init', '-q', '-b', 'main')
  git(main, 'commit', '-q', '--allow-empty', '-m', 'first')
  git(main, 'worktree', 'add', '-q', '-b', 'side', side)
  writeFileSync(join(side, 'staged'), 'staged\n')
  git(side, 'add', 'staged')
  const dir = join(main, '.git/worktrees/side')
  const variables = { GIT_DIR: dir, GIT_WORK_TREE: side, GIT_INDEX_FILE: join(dir, 'index') }
  // Every file: commits, branches, worktrees, indexes, settings and what is checked out
  const state = () =>
    Object.fromEntries(
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => !entry.isDirectory())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
        .map((path) => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]),
    )
  return { side, variables, state }
}

/** The names of the tests that passed and failed */
const vitest = async (args: string[], env: object, from = '.') => {
  const report = join(mkdtempSync(join(home, 'report-')), 'report.json')
  const how = ['run', '--reporter=json', `--outputFile=${report}`, ...args]
  const options = { cwd: join(copy, from), env: { ...clean, ...env }, timeout: 170_000 }
  const says = await new Promise<string>((done) => {
    execFile('node', [resolve('node_modules/vitest/vitest.mjs'), ...how], options, (_, out, err) =>
      done(`${out}\n${err}`),
    )
  })
  if (!existsSync(report)) throw new Error(says)
  const { testResults } = JSON.parse(readFileSync(report, 'utf8')) as {
    testResults: { assertionResults: { title: string; status: string }[] }[]
  }
  const all = testResults.flatMap(({ assertionResults }) => assertionResults)
  const names = (wanted: string) =>
    all.filter(({ status }) => status === wanted).map(({ title }) => title)
  return { passed: names('passed').sort(), failed: names('failed') }
}

const RULES = ['workflow.test.ts', 'rules.test.ts']
const NO_CONFIG = ['--config', 'empty.config.ts', '--testTimeout=60000', '--hookTimeout=60000']
const GUARDED = ['a change to a guarded folder does', 'so does moving a file out of one']
const REMOVE = ['the clean-up takes the full path of a worktree, and nothing else']
const IN_RULES = [
  'a new copy is refused, an old one does not block anybody',
  'inspect the plain merge without running the proposed scripts',
]

// From each file that uses git, tests that commit and need no Docker. The two kinds of “pnpm test” run apart, because
// the one with Docker starts with scripts/worktree/database.ts, which takes the variables away by itself
test.each([
  {
    run: 'pnpm test, without Docker',
    args: ['scripts/guarded/check.test.ts', 'scripts/guarded/forgetful.test.ts'],
    names: ['a forgetful one', ...GUARDED],
  },
  {
    run: 'pnpm test, with Docker',
    args: ['scripts/worktree/database.test.ts'],
    names: REMOVE,
  },
  {
    run: 'pnpm rules',
    args: ['--config', 'scripts/rules/vitest.config.ts', ...RULES, 'rules/forgetful.test.ts'],
    names: ['a forgetful one', ...IN_RULES],
  },
  // The rest finds neither configuration, so each file has to take the variables away by itself
  {
    run: 'another root',
    args: ['--root', 'scripts/guarded', 'check.test.ts'],
    names: GUARDED,
  },
  {
    run: 'started in the folder of the test',
    args: ['check.test.ts'],
    names: GUARDED,
    // There the test does not find its script and fails, but only after it has used git
    from: 'scripts/guarded',
  },
  {
    run: 'another configuration',
    args: [...NO_CONFIG, 'check.test.ts', 'database.test.ts', ...RULES],
    names: [...GUARDED, ...REMOVE, ...IN_RULES],
  },
])(
  '$run: the repository that the variables of git lead to stays as it was',
  async ({ run, args, names, from }) => {
    const { side, variables, state } = madeUp(run)
    const before = state()
    expect(Object.keys(before).length).toBeGreaterThan(10)
    const ran = await vitest([...args, '-t', names.join('|')], variables, from)
    expect.soft(state()).toEqual(before)
    const sorted = [...names].sort()
    expect.soft(ran).toEqual(from ? { passed: [], failed: names } : { passed: sorted, failed: [] })
    if (run !== 'pnpm test, with Docker') return
    // What runs before the tests asks for the database of its own worktree
    expect(readFileSync(asked, 'utf8')).toContain(nameFor(copy))
    expect(readFileSync(asked, 'utf8')).not.toContain(nameFor(side))
  },
  180_000,
)

/** Whether the code names the module that starts programs: in an import, or as a text of its own, because import(),
 * require and process.getBuiltinModule take it from anywhere. Comments, longer texts and types do not count */
const starts = (node: ts.Node): boolean => {
  if (ts.isLiteralTypeNode(node) || (ts.isExportDeclaration(node) && node.isTypeOnly)) return false
  if (ts.isImportDeclaration(node) && node.importClause) {
    const { isTypeOnly, name, namedBindings: names } = node.importClause
    const each = names && ts.isNamedImports(names) && names.elements.length > 0
    if (isTypeOnly || (!name && each && names.elements.every((one) => one.isTypeOnly))) return false
  }
  if (ts.isStringLiteralLike(node)) return /^(node:)?child_process$/.test(node.text)
  return ts.forEachChild(node, starts) ?? false
}

/** The files that can start a program, and those of them without the import. Git lists the hidden ones as well */
const starting = (folder: string) => {
  const listed = git(
    folder,
    'ls-files',
    '-zco',
    '--exclude-standard',
    'apps',
    'packages',
    'scripts',
  )
  const files = String(listed)
    .split('\0')
    .filter((path) => /\.[cm]?[jt]sx?$/i.test(path) && existsSync(join(folder, path)))
    .map((path) => {
      const text = readFileSync(join(folder, path), 'utf8')
      return ts.createSourceFile(path, text, ts.ScriptTarget.Latest)
    })
    .filter(starts)
  const has = ({ fileName, statements }: ts.SourceFile) =>
    statements.some(
      (one) =>
        ts.isImportDeclaration(one) &&
        !one.importClause &&
        ts.isStringLiteral(one.moduleSpecifier) &&
        one.moduleSpecifier.text.startsWith('.') &&
        join(dirname(fileName), one.moduleSpecifier.text) === 'scripts/git/by-folder.ts',
    )
  const names = (found: ts.SourceFile[]) => found.map(({ fileName }) => fileName).sort()
  return { all: names(files), without: names(files.filter((file) => !has(file))) }
}

// What a file imports runs before its own code. So where each file that can start a program has this import, the
// variables are gone before any of them does, in whatever order the files import each other
test('no file that can start a program lacks the import of by-folder.ts', () => {
  const { all, without } = starting('.')
  expect(all).toContain('scripts/guarded/check.test.ts')
  expect(without).toEqual([])
})

test('the import is asked for where it is missing, and only there', () => {
  const ours = "import '../git/by-folder.ts'\n"
  const start = "import { spawn } from 'node:child_process'\nspawn('git')\n"
  const refused = {
    // A hidden test, and a test that only writes the import into a sample: both are from the review of #111
    'scripts/guarded/.probe.test.ts': FORGETFUL,
    'scripts/guarded/probe.test.ts': `${FORGETFUL}\nexport const sample = \`\n${ours}\`\n`,
    'scripts/.hidden/probe.ts': start,
    'apps/web/probe.spec.tsx': start,
    'packages/core/probe.test.mts': start,
    'packages/server/helper.js': start,
    'scripts/a/commented.ts': `// ${ours}/*\n${ours}*/\n${start}`,
    'scripts/a/elsewhere.ts': `import './git/by-folder.ts'\n${start}`,
    'scripts/a/late.ts': `await import('../git/by-folder.ts')\n${start}`,
    'scripts/a/type.ts': `import type {} from '../git/by-folder.ts'\n${start}`,
    'scripts/a/mixed.ts': "import { type ChildProcess, spawn } from 'child_process'\n",
    'scripts/a/passed-on.ts': "export { spawn } from 'node:child_process'\n",
    'scripts/a/import.ts': "await import('node:child_process')\n",
    'scripts/a/require.cjs': "require('child_process')\n",
    'scripts/a/made-require.ts':
      "import { createRequire } from 'node:module'\nconst load = createRequire(import.meta.url)\nload('child_process')\n",
    'scripts/a/extended.cjs': "class A extends require('child_process').ChildProcess {}\n",
    'scripts/a/built-in.ts': "process.getBuiltinModule('node:child_process')\n",
    'scripts/a/named.ts': "const name = 'node:child_process'\nawait import(name)\n",
  }
  const fine = {
    'scripts/a/first.ts': ours + start,
    'scripts/a/last.ts': `// A comment\n/* and one more */\n${start}${ours}`,
    'packages/core/deep/far.test.ts': `import '../../../scripts/git/by-folder.ts'\n${start}`,
  }
  const cannotStart = {
    'scripts/a/only-type.ts':
      "import type { ChildProcess } from 'node:child_process'\nimport { type Serializable } from 'child_process'\nexport type { ChildProcess, Serializable }\nexport type A = typeof import('node:child_process')\n",
    'scripts/a/only-text.ts':
      "// import 'node:child_process'\nexport const text = `\nimport { spawn } from 'node:child_process'\n`\n",
  }
  const folder = join(home, 'examples')
  for (const [path, text] of Object.entries({ ...refused, ...fine, ...cannotStart })) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
  git(folder, 'init', '-q')
  const { all, without } = starting(folder)
  expect(without).toEqual(Object.keys(refused).sort())
  expect(all).toEqual(Object.keys({ ...refused, ...fine }).sort())
})

test('the check of types looks at the files of its own folder', () => {
  const file = 'packages/parts/unnamed/index.ts'
  mkdirSync(join(copy, 'packages/parts/unnamed'))
  writeFileSync(join(copy, file), 'export const a = 1\n')
  const { status, stderr } = spawnSync('node', ['scripts/types/check.ts'], {
    cwd: copy,
    encoding: 'utf8',
    env: { ...clean, ...madeUp('types').variables },
  })
  expect(stderr).toContain(`${file}: no tsconfig.json names it`)
  expect(status).toBe(1)
})

test('every variable of git goes, and no other', () => {
  // The first is one that git itself does not count among those of a repository
  const gone = ['GIT_TEMPLATE_DIR', 'GIT_CONFIG_GLOBAL', 'GIT_AUTHOR_DATE', 'GIT_COMMON_DIR']
  const env = { PATH: clean.PATH, GITHUB_OUTPUT: 'stays', GIT: 'stays' }
  const says = execFileSync(
    'node',
    [
      '--import',
      resolve('scripts/git/by-folder.ts'),
      '-p',
      'JSON.stringify(Object.keys(process.env))',
    ],
    { encoding: 'utf8', env: { ...env, ...Object.fromEntries(gone.map((name) => [name, home])) } },
  )
  const left = (JSON.parse(says) as string[]).filter((name) => name.startsWith('GIT'))
  // Each system lists them in an order of its own
  expect(left.sort()).toEqual(['GIT', 'GITHUB_OUTPUT'])
})
