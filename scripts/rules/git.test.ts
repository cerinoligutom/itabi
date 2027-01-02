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
  ...Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(GIT_|XDG_CONFIG_HOME$)/.test(name)),
  ),
  // Nobody's own settings of git, also where by-folder.ts is missing or wrong
  HOME: join(home, 'nobody'),
  NO_COLOR: '1',
  PATH: `${join(home, 'bin')}:${process.env.PATH}`,
  TMPDIR: join(home, 'tmp'),
}
const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com']
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...who, '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd,
    env: { ...clean, GIT_CONFIG_NOSYSTEM: '1' },
  })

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
  for (const folder of ['bin', 'tmp', 'copy', 'nobody']) mkdirSync(join(home, folder))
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

/** Every file: commits, branches, worktrees, indexes, settings and what is checked out */
const stateOf = (folder: string) =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]),
  )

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
  return { main, side, variables, state: () => stateOf(folder) }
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

// Each run goes through all files that use git, once with the configurations and once without
test.each([
  {
    run: 'pnpm test',
    args: ['scripts/guarded/check.test.ts', 'scripts/guarded/forgetful.test.ts'],
    names: ['a forgetful one', ...GUARDED],
  },
  {
    run: 'pnpm rules',
    args: ['--config', 'scripts/rules/vitest.config.ts', ...RULES, 'rules/forgetful.test.ts'],
    names: ['a forgetful one', ...IN_RULES],
  },
  {
    run: 'another configuration',
    args: [...NO_CONFIG, 'check.test.ts', 'database.test.ts', ...RULES],
    names: [...GUARDED, ...REMOVE, ...IN_RULES],
  },
])(
  '$run: a person’s own settings of git change nothing',
  async ({ run, args, names }) => {
    const person = join(home, `person, ${run}`)
    const ran = join(person, 'ran')
    const hooks = join(person, 'template/hooks')
    mkdirSync(hooks, { recursive: true })
    mkdirSync(join(person, '.config/git'), { recursive: true })
    const note = `#!/bin/sh\necho "$0" >> '${ran}'\nexit 1\n`
    for (const file of ['hooks/pre-commit', 'hooks/commit-msg', 'hooks/post-checkout', 'sign'])
      writeFileSync(join(person, 'template', file), note, { mode: 0o755 })
    writeFileSync(
      join(person, '.gitconfig'),
      `[init]
  defaultBranch = trunk
  templateDir = "${join(person, 'template')}"
[commit]
  gpgSign = true
[tag]
  gpgSign = true
[gpg]
  program = "${join(person, 'template/sign')}"
`,
    )
    // Git reads this one without being told, and then it adds no file
    writeFileSync(join(person, '.config/git/ignore'), '*\n')

    // They do count where nothing keeps them out
    const own = { cwd: person, encoding: 'utf8', env: { ...clean, HOME: person } } as const
    const plain = (...rest: string[]) => spawnSync('git', rest, own)
    plain('init', '-q', 'sample')
    expect(plain('-C', 'sample', 'branch', '--show-current').stdout).toBe('trunk\n')
    expect(plain('-C', 'sample', 'check-ignore', 'any').stdout).toBe('any\n')
    const commit = ['commit', '-q', '--allow-empty', '-m', 'a']
    expect(plain('-C', 'sample', ...who, ...commit).status).not.toBe(0)
    expect(plain('-C', 'sample', ...who, ...commit, '--no-verify').status).not.toBe(0)
    const noted = readFileSync(ran, 'utf8')
    expect(noted).toContain('hooks/pre-commit')
    expect(noted).toContain('template/sign')

    expect.soft(await vitest([...args, '-t', names.join('|')], { HOME: person })).toEqual({
      passed: [...names].sort(),
      failed: [],
    })
    expect(readFileSync(ran, 'utf8')).toBe(noted)
  },
  180_000,
)

/** Runs the command that “pnpm install” runs by itself, in a made-up folder */
const prepare = (folder: string, variables: object) => {
  for (const path of ['lefthook.yml', 'package.json', 'scripts/git'])
    cpSync(path, join(folder, path), { recursive: true })
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: { prepare: string }
  }
  const PATH = `${resolve('node_modules/.bin')}:${clean.PATH}`
  const options = { cwd: folder, encoding: 'utf8', env: { ...clean, PATH, ...variables } } as const
  return () => spawnSync('sh', ['-c', scripts.prepare], options)
}

test.each(['three variables', 'GIT_DIR alone', 'a folder for hooks', 'no variable'])(
  'pnpm install sets up the hooks of the main checkout, and of no other repository: %s',
  (kind) => {
    const other = madeUp(`other, ${kind}`)
    const { main } = madeUp(`hooks, ${kind}`)
    const hooks = join(other.main, '.git/hooks')
    const variables = {
      'three variables': other.variables,
      'GIT_DIR alone': { GIT_DIR: join(other.main, '.git') },
      'a folder for hooks': {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'core.hooksPath',
        GIT_CONFIG_VALUE_0: hooks,
      },
      'no variable': {},
    }[kind]!
    const run = prepare(main, variables)
    const before = other.state()
    const { status, stderr } = run()
    expect.soft(other.state()).toEqual(before)
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' })
    for (const hook of ['pre-commit', 'commit-msg'])
      expect(readFileSync(join(main, '.git/hooks', hook), 'utf8')).toContain('lefthook')
  },
)

test('pnpm install does nothing in a linked worktree', () => {
  const other = madeUp('other, linked')
  const { side, state } = madeUp('linked')
  for (const variables of [{}, other.variables]) {
    const run = prepare(side, variables)
    const before = [state(), other.state()]
    expect(run()).toMatchObject({ status: 0, stdout: '', stderr: '' })
    expect([state(), other.state()]).toEqual(before)
  }
})

test('the made-up clone for the GitHub scripts stays apart, even if by-folder.ts does nothing', () => {
  const { main, variables, state } = madeUp('github')
  const folder = join(home, 'without')
  for (const path of ['scripts/git', 'scripts/github'])
    cpSync(path, join(folder, path), { recursive: true })
  writeFileSync(join(folder, 'scripts/git/by-folder.ts'), '')
  // A person's own template folder would bring its files along
  const person = join(home, 'person, github')
  mkdirSync(join(person, 'template'), { recursive: true })
  writeFileSync(join(person, 'template/brought'), '')
  const settings = `[init]\n  templateDir = "${join(person, 'template')}"\n`
  writeFileSync(join(person, '.gitconfig'), settings)
  const script = `import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { standIn } from './scripts/github/stand-in.ts'
const github = standIn({ upstream: 'example.invalid/test/book' }, { 'a.b': 'c' })
const other = join(github.other('other', { origin: 'example.invalid/test/other' }), '.git')
const own = join(dirname(dirname(other)), 'book/.git')
console.log(JSON.stringify([own, other].map((path) => [
  readFileSync(join(path, 'config'), 'utf8').match(/example.invalid.*/g),
  readdirSync(path).includes('brought'),
])))
github.close()
`
  writeFileSync(join(folder, 'set-up.ts'), script)
  const before = state()
  for (const astray of [
    variables,
    { GIT_DIR: join(main, '.git') },
    { GIT_CONFIG: join(main, '.git/config') },
  ]) {
    const { status, stdout, stderr } = spawnSync('node', ['set-up.ts'], {
      cwd: folder,
      encoding: 'utf8',
      env: { ...clean, HOME: person, ...astray },
    })
    expect.soft(state()).toEqual(before)
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' })
    expect(JSON.parse(stdout)).toEqual([
      [['example.invalid/test/book'], false],
      [['example.invalid/test/other'], false],
    ])
  }
})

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

test('every variable of git goes, and no other, and in a test nobody’s own settings count', () => {
  // The first is one that git itself does not count among those of a repository
  const gone = ['GIT_TEMPLATE_DIR', 'GIT_CONFIG_GLOBAL', 'GIT_AUTHOR_DATE', 'GIT_COMMON_DIR']
  const env = { PATH: clean.PATH, GITHUB_OUTPUT: 'stays', GIT: 'stays' }
  const left = (more: object) => {
    const says = execFileSync(
      'node',
      ['--import', resolve('scripts/git/by-folder.ts'), '-p', 'JSON.stringify(process.env)'],
      {
        encoding: 'utf8',
        env: { ...env, ...Object.fromEntries(gone.map((name) => [name, home])), ...more },
      },
    )
    const all = Object.entries(JSON.parse(says) as Record<string, string>)
    return Object.fromEntries(all.filter(([name]) => name.startsWith('GIT')))
  }
  expect(left({})).toEqual({ GIT: 'stays', GITHUB_OUTPUT: 'stays' })
  const settings = resolve('scripts/git/tests.gitconfig')
  expect(left({ VITEST: 'true' })).toEqual({
    GIT: 'stays',
    GITHUB_OUTPUT: 'stays',
    GIT_CONFIG_GLOBAL: settings,
    GIT_CONFIG_NOSYSTEM: '1',
  })
  expect(existsSync(settings)).toBe(true)
})
