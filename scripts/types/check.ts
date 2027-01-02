// Checks the types of every package, each with only what it runs in, and fails if a file is left out
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { relative } from 'node:path'

import type TS from 'typescript'

// With GIT_DIR set, git may list no file at all, and then none is missing
import '../git/by-folder.ts'

const { default: ts } = await import('typescript').catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  console.error('TypeScript is missing. Run “pnpm install” first')
  process.exit(1)
})

const BASE = 'tsconfig.base.json'
const TESTS = 'scripts/types/tests/tsconfig.json'
// The core, the features and the roles run without Node and without a browser. Only this one counts for them
const PLAIN = 'packages/tsconfig.json'
const isPlain = (path: string) => /^packages\/(core|features|roles)\//.test(path)
const isTest = (path: string) => path.endsWith('.test.ts')
const NODE = /\/node_modules\/@types\/node\//
const BROWSER = /\/node_modules\/typescript\/lib\/lib\.(dom|webworker)\./
const local = (path: string) => relative('.', path)
const problems = new Set<string>()
const report = (errors: readonly TS.Diagnostic[]) => {
  for (const error of errors) problems.add(ts.formatDiagnostic(error, host).trim())
}
const host = {
  ...ts.sys,
  getCanonicalFileName: (name: string) => name,
  getNewLine: () => '\n',
  onUnRecoverableConfigFileDiagnostic: (error: TS.Diagnostic) => report([error]),
}
const parse = (project: string) => {
  const config = ts.getParsedCommandLineOfConfigFile(project, {}, host)
  if (!config) return
  const errors = ts.getConfigFileParsingDiagnostics(config)
  report(errors)
  if (!errors.length) return config
}

// The parser distinguishes directives from words in comments or strings.
type Parsed = TS.SourceFile & {
  checkJsDirective?: { enabled: boolean }
  commentDirectives?: { type: number }[]
}
const switchedOff = (file: Parsed) => {
  if (file.checkJsDirective?.enabled === false) return '@ts-nocheck'
  // 0 is @ts-expect-error, which complains itself once there is no error
  return file.commentDirectives?.some(({ type }) => type !== 0) ? '@ts-ignore' : undefined
}

// Compare the declarations a browser and a test infer, without writing anything to disk.
// An explicit typeof can look identical in both declarations while naming different overloads.
const compare = (program: TS.Program, files: string[], options: TS.CompilerOptions) => {
  const tests = ts.createProgram(files, { ...options, types: [...(options.types ?? []), 'node'] })
  const declaration = (source: TS.Program, path: string) => {
    const file = source.getSourceFile(path)
    if (!file) return undefined
    let text = ''
    const result = source.emit(file, (_, data) => (text += data), undefined, true)
    report(result.diagnostics)
    return text
  }
  const checker = program.getTypeChecker()
  const globalFunction = (decl: TS.Declaration) =>
    ts.isFunctionDeclaration(decl) && program.isSourceFileDefaultLibrary(decl.getSourceFile())
  const timer = (node: TS.Node, scope: TS.SourceFile): string | undefined => {
    if (ts.isTypeQueryNode(node)) {
      const symbol =
        node.getSourceFile() === scope
          ? checker.getSymbolAtLocation(node.exprName)
          : checker.resolveName(node.exprName.getText(), scope, ts.SymbolFlags.Value, false)
      // Node adds compatible signatures for fetch and structuredClone. Only global timers
      // take or return NodeJS.Timeout where a browser uses a number.
      if (
        symbol?.declarations?.some(globalFunction) &&
        /^(set|clear)(Timeout|Interval)$/.test(symbol.name)
      )
        return symbol.name
    }
    return ts.forEachChild(node, (child) => timer(child, scope))
  }
  for (const path of files) {
    const file = program.getSourceFile(path)
    if (!file) continue
    const text = declaration(program, path) ?? ''
    const api = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
    const name = timer(file, file) ?? timer(api, file)
    if (name)
      problems.add(`${local(path)}: Node overloads ${name}. Write the browser type explicitly`)
    if (text !== declaration(tests, path))
      problems.add(`${local(path)}: exported types differ with Node. Write the browser type`)
  }
}

const base = parse(BASE)?.options ?? {}
const elsewhere = new Set<string>()
const named = new Set<string>()
const look = (project: string) => {
  const config = parse(project)
  if (!config) return
  const { fileNames, options } = config
  for (const path of fileNames.map(local)) {
    if (project !== TESTS) elsewhere.add(path)
    if (project === PLAIN || !isPlain(path) || isTest(path)) named.add(path)
  }
  for (const name of Object.keys({ ...base, ...options })) {
    if (['lib', 'types', 'configFilePath'].includes(name)) continue
    if (JSON.stringify(base[name]) !== JSON.stringify(options[name]))
      problems.add(`${project}: “${name}” differs from ${BASE}. Only “lib” and “types” may`)
  }
  const browser = options.lib?.some((name) => /^lib\.(dom|webworker)/.test(name))
  const compareTypes = browser && project !== TESTS
  const emit = { declaration: true, emitDeclarationOnly: true, noEmit: false, rootDir: '.' }
  const settings = compareTypes ? { ...options, ...emit, stableTypeOrdering: true } : options
  const program = ts.createProgram(fileNames, settings)
  if (fileNames.some((path) => !program.getSourceFile(path)))
    problems.add(`${project}: incomplete file list from TypeScript`)
  // A test sees both environments. Judge the imported code in its own project.
  for (const error of ts.getPreEmitDiagnostics(program))
    if (project !== TESTS || !error.file || !elsewhere.has(local(error.file.fileName)))
      report([error])
  if (compareTypes) compare(program, fileNames, settings)
  const brought = (name: string) =>
    problems.add(
      `${project} does not ask for the types of ${name}, but an import or a reference brings them in. “tsc -p ${project} --explainFiles” says which`,
    )
  for (const file of program.getSourceFiles()) {
    const path = local(file.fileName)
    const off = switchedOff(file)
    if (off && path.startsWith('packages/')) problems.add(`${path}: ${off} switches the check off`)
    if (file.isDeclarationFile && !path.includes('node_modules/'))
      problems.add(`${path}: write it as a .ts file. tsc does not check declarations of our own`)
    if (!options.types?.includes('node') && NODE.test(file.fileName)) brought('Node')
    if (!browser && BROWSER.test(file.fileName)) {
      if (!options.lib)
        problems.add(`${project}: without “lib”, TypeScript includes browser types by default`)
      else brought('a browser')
    }
  }
}

// Git also lists the hidden files, which a pattern in a tsconfig.json passes over, and leaves out what a tool made
const all = execFileSync('git', ['ls-files', '-zco', '--exclude-standard', 'packages'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter((path) => path !== '' && existsSync(path))
const own = all.filter((path) => /(^|\/)tsconfig\.json$/.test(path) && !isPlain(path))
for (const project of new Set([PLAIN, ...own, 'scripts/tsconfig.json', TESTS])) look(project)

for (const path of all.filter((name) => /\.([cm]?tsx?|vue)$/i.test(name))) {
  if (path.endsWith('.vue')) problems.add(`${path}: tsc cannot check it. Screens live in apps`)
  else if (!named.has(path))
    problems.add(
      isPlain(path) && !isTest(path)
        ? `${path}: ${PLAIN} has to name it`
        : `${path}: no tsconfig.json names it. A package needs one with what it runs in, like packages/parts/encryption/tsconfig.json, and no name may begin with a dot`,
    )
}
if (problems.size) {
  console.error([...problems].join('\n'))
  process.exitCode = 1
}
