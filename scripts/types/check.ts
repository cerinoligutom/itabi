// Checks the types of every package, each with only what it runs in, and fails if a file is left out
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, normalize, relative } from 'node:path'

const BASE = 'tsconfig.base.json'
const TESTS = 'scripts/types/tests/tsconfig.json'
// The core, the features and the roles run without Node and without a browser. Only this one counts for them
const PLAIN = 'packages/tsconfig.json'
const isPlain = (path: string) => /^packages\/(core|features|roles)\//.test(path)
const isTest = (path: string) => path.endsWith('.test.ts')
const SURROUNDINGS = [
  { name: 'Node', asks: /^node$/, file: /\/node_modules\/@types\/node\// },
  {
    name: 'a browser',
    asks: /^(dom|webworker)/,
    file: /\/node_modules\/typescript\/lib\/lib\.(dom|webworker)\./,
  },
]
type Options = { lib?: string[]; types?: string[]; [name: string]: unknown }

const tsc = (...args: string[]) =>
  new Promise<{ ok: boolean; says: string }>((done, fail) => {
    const run = spawn('tsc', args, { stdio: ['ignore', 'pipe', 'inherit'] })
    let says = ''
    run.stdout.setEncoding('utf8').on('data', (text: string) => (says += text))
    run.on('error', fail).on('close', (code) => done({ ok: code === 0, says }))
  })

const settings = async (project: string) => {
  const { ok, says } = await tsc('-p', project, '--showConfig')
  if (!ok) throw Error(`${project}: ${says}`)
  const { compilerOptions, files = [] }: { compilerOptions: Options; files?: string[] } =
    JSON.parse(says)
  return { compilerOptions, files: files.map((path) => normalize(join(dirname(project), path))) }
}

const look = async (project: string, base: Options) => {
  const { compilerOptions, files } = await settings(project)
  const { lib = [], types = [], ...rest } = compilerOptions
  const loose = Object.keys({ ...base, ...rest }).filter(
    (name) => JSON.stringify(base[name]) !== JSON.stringify(rest[name]),
  )
  // It is not run at all then, because a changed setting could make tsc write files
  if (loose.length > 0) {
    const problems = loose.map(
      (name) => `${project}: “${name}” differs from ${BASE}. Only “lib” and “types” may`,
    )
    return { project, files, problems }
  }
  const { ok, says } = await tsc('-p', project, '--listFiles', '--pretty', 'false')
  // An error can go on over several lines, which begin with a space
  const lines = says.split(/\r?\n(?!\s)/).filter((line) => line !== '')
  const problems = lines.filter((line) => !isAbsolute(line))
  if (!ok && problems.length === 0) problems.push(`${project}: tsc failed`)
  for (const path of lines.filter((line) => isAbsolute(line) && !line.includes('/node_modules/')))
    if (/\.d\.([^/]+\.)?[cm]?ts$/i.test(path))
      problems.push(
        `${relative('.', path)}: write it as a .ts file. tsc does not check declarations of our own`,
      )
  // One import can bring in all of Node's types, for every file that is checked with it
  for (const { name, asks, file } of SURROUNDINGS) {
    if (![...lib, ...types].some((one) => asks.test(one)) && lines.some((line) => file.test(line)))
      problems.push(
        `${project} does not ask for the types of ${name}, but an import or a reference brings them in. “tsc -p ${project} --explainFiles” says which`,
      )
  }
  return { project, files, problems }
}

const check = async () => {
  // Git also lists the hidden files, which a pattern in a tsconfig.json passes over, and leaves out what a tool made
  const all = execFileSync('git', ['ls-files', '-zco', '--exclude-standard', 'packages'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter((path) => path !== '' && existsSync(path))
  const own = all.filter((path) => /(^|\/)tsconfig\.json$/.test(path) && !isPlain(path))
  const { compilerOptions: base } = await settings(BASE)
  const projects = [...new Set([PLAIN, ...own, TESTS, 'scripts/tsconfig.json'])]
  const results = await Promise.all(projects.map((project) => look(project, base)))
  // Node and a browser clash, over setTimeout for one. So the tests do not judge code that its own project checks
  const elsewhere = new Set(
    results.flatMap(({ project, files }) => (project === TESTS ? [] : files)),
  )
  const problems = results.flatMap((result) =>
    result.problems.filter(
      (text) =>
        result.project !== TESTS || !elsewhere.has(/^(.+?)\(\d+,\d+\): /.exec(text)?.[1] ?? ''),
    ),
  )

  for (const path of all.filter((name) => /\.([cm]?tsx?|vue)$/i.test(name))) {
    // Only the files a project names itself. One that is merely imported is seen with the wrong surroundings
    const named = results.filter(({ files }) => files.includes(path)).map(({ project }) => project)
    const off = /@ts-(nocheck|ignore)/.exec(readFileSync(path, 'utf8'))
    if (off) problems.push(`${path}: ${off[0]} switches the check off`)
    if (path.endsWith('.vue')) problems.push(`${path}: tsc cannot check it. Screens live in apps`)
    else if (isPlain(path) && !isTest(path) && !named.includes(PLAIN))
      problems.push(`${path}: ${PLAIN} has to name it`)
    else if (named.length === 0)
      problems.push(
        `${path}: no tsconfig.json names it. A package needs one with what it runs in, like packages/parts/encryption/tsconfig.json, and no name may begin with a dot`,
      )
  }
  return problems
}

const problems = await check().catch((error: NodeJS.ErrnoException) => [
  error.code === 'ENOENT' ? 'tsc or git is missing. Run “pnpm install” first' : error.message,
])
if (problems.length > 0) {
  console.error([...new Set(problems)].join('\n'))
  process.exitCode = 1
}
