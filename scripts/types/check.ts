// Checks the types of every package, each with only what it runs in, and fails if a file is left out
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { relative } from 'node:path'

import type TS from 'typescript'

const BASE = 'tsconfig.base.json'
const TESTS = 'scripts/types/tests/tsconfig.json'
// The core, the features and the roles run without Node and without a browser. Only this one counts for them
const PLAIN = 'packages/tsconfig.json'
const isPlain = (path: string) => /^packages\/(core|features|roles)\//.test(path)
const isTest = (path: string) => path.endsWith('.test.ts')
const NODE = { name: 'Node', asks: /^node$/, file: /\/node_modules\/@types\/node\// }
const BROWSER = {
  name: 'a browser',
  asks: /^(dom|webworker)/,
  file: /\/node_modules\/typescript\/lib\/lib\.(dom|webworker)\./,
}
type Options = { lib?: string[]; types?: string[]; [name: string]: unknown }

/** The file that an error is about */
const place = (error: string) => /^(.+?)\(\d+,\d+\): /.exec(error)?.[1] ?? ''

const tsc = (...args: string[]) =>
  new Promise<{ code: number | null; end: string; says: string }>((done, fail) => {
    const run = spawn('tsc', args, { stdio: ['ignore', 'pipe', 'inherit'] })
    let says = ''
    run.stdout.setEncoding('utf8').on('data', (text: string) => (says += text))
    run
      .on('error', fail)
      .on('close', (code, signal) => done({ code, end: `tsc broke off (${signal ?? code})`, says }))
  })

// TypeScript itself says what counts as such a comment. It is only asked about a file that has the words in it
const switchedOff = async (path: string) => {
  const text = readFileSync(path, 'utf8')
  if (!/@ts-(nocheck|ignore)/i.test(text)) return undefined
  const { default: ts } = await import('typescript')
  const file: TS.SourceFile & {
    checkJsDirective?: { enabled: boolean }
    commentDirectives?: { type: number }[]
  } = ts.createSourceFile(path, text, ts.ScriptTarget.Latest)
  if (file.checkJsDirective?.enabled === false) return '@ts-nocheck'
  // 0 is @ts-expect-error, which complains itself once there is no error
  return file.commentDirectives?.some(({ type }) => type !== 0) ? '@ts-ignore' : undefined
}

const settings = async (project: string) => {
  const { code, end, says } = await tsc('-p', project, '--showConfig')
  if (code !== 0) throw Error(`${project}: ${says.trim() || end}`)
  return JSON.parse(says).compilerOptions as Options
}

// Only a type query on a global timer changes meaning in Node. Even Window has its own methods.
const timerQueries = (ts: typeof TS, config: TS.ParsedCommandLine) => {
  const program = ts.createProgram(config.fileNames, config.options)
  const checker = program.getTypeChecker()
  const globalFunction = (decl: TS.Declaration) =>
    ts.isFunctionDeclaration(decl) && program.isSourceFileDefaultLibrary(decl.getSourceFile())
  const usesTimer = (node: TS.Node): true | undefined => {
    if (ts.isTypeQueryNode(node)) {
      const symbol = checker.getSymbolAtLocation(node.exprName)
      if (
        (symbol?.name === 'setTimeout' || symbol?.name === 'setInterval') &&
        symbol.declarations?.some(globalFunction)
      )
        return true
    }
    return ts.forEachChild(node, usesTimer)
  }
  return config.fileNames.filter((path) => {
    const file = program.getSourceFile(path)
    return file && usesTimer(file)
  })
}

const look = async (project: string, base: Options) => {
  const { lib = [], types = [], ...rest } = await settings(project)
  // --showConfig can omit explicit files when include is empty. Ask for the actual roots.
  const { default: ts } = await import('typescript')
  const host: TS.ParseConfigFileHost = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) {
      throw Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    },
  }
  const config = ts.getParsedCommandLineOfConfigFile(project, {}, host)
  if (!config) throw Error(`Cannot read ${project}`)
  const files = config.fileNames.map((path) => relative('.', path))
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
  const asksFor = ({ asks }: typeof NODE) => [...lib, ...types].some((name) => asks.test(name))
  // A test also sees Node, and would work out another type for what is left open here. So it has to be written down
  const written = project !== TESTS && asksFor(BROWSER)
  const { code, end, says } = await tsc(
    ...['-p', project, '--listFiles', '--pretty', 'false'],
    ...(written ? ['--declaration', '--isolatedDeclarations'] : []),
  )
  // Diagnostics come first. Each listed path is absolute and can itself contain a line break.
  const [diagnostics = '', ...lines] = ('\n' + says.trimEnd()).split(/\r?\n(?=\/)/)
  const errors = diagnostics.trim() ? diagnostics.trim().split(/\r?\n(?!\s)/) : []
  const read = lines.map((line) => relative('.', line))
  // What is only imported belongs to another project, which may leave its types open
  const problems = errors.filter(
    (error) => !/: error TS90\d\d: /.test(error) || files.includes(place(error)),
  )
  // 1 and 2 stand for errors. The files are listed after those, so all of them are there if tsc got to its end
  const ended = code === 0 || ((code === 1 || code === 2) && errors.length > 0)
  if (!ended || !read.length) problems.push(`${project}: ${end}`)
  else if (!files.every((path) => read.includes(path)))
    problems.push(`${project}: incomplete file list from tsc`)

  for (const path of read.filter((one) => !one.includes('node_modules/')))
    if (/\.d\.([^/]+\.)?[cm]?ts$/i.test(path))
      problems.push(`${path}: write it as a .ts file. tsc does not check declarations of our own`)
  for (const path of written ? timerQueries(ts, config) : [])
    problems.push(
      `${relative('.', path)}: write “number” for a timer. With “typeof”, a test sees the one of Node`,
    )
  // One import can bring in all of Node's types, for every file that is checked with it
  for (const one of [NODE, BROWSER])
    if (!asksFor(one) && lines.some((line) => one.file.test(line)))
      problems.push(
        `${project} does not ask for the types of ${one.name}, but an import or a reference brings them in. “tsc -p ${project} --explainFiles” says which`,
      )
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
  const base = await settings(BASE)
  const projects = [...new Set([PLAIN, ...own, TESTS, 'scripts/tsconfig.json'])]
  const results = await Promise.all(projects.map((project) => look(project, base)))
  // Node and a browser clash, over setTimeout for one. So the tests do not judge code that its own project checks
  const elsewhere = new Set(
    results.flatMap(({ project, files }) => (project === TESTS ? [] : files)),
  )
  const problems = results.flatMap((result) =>
    result.problems.filter((text) => result.project !== TESTS || !elsewhere.has(place(text))),
  )

  for (const path of all.filter((name) => /\.([cm]?tsx?|vue)$/i.test(name))) {
    // Only the files a project names itself. One that is merely imported is seen with the wrong surroundings
    const named = results.filter(({ files }) => files.includes(path)).map(({ project }) => project)
    const off = await switchedOff(path)
    if (off) problems.push(`${path}: ${off} switches the check off`)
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
