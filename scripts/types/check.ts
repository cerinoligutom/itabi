// Checks the types of every package, each with only what it runs in, and fails if a file is left out
import { spawn } from 'node:child_process'
import { globSync } from 'node:fs'
import { dirname, isAbsolute, join, normalize } from 'node:path'

const exclude = ['**/node_modules', '**/dist']
// These run without Node and without a browser, so only packages/tsconfig.json counts for them
const PLAIN = /^packages\/(core|features|roles)\//
const SURROUNDINGS = [
  { name: 'Node', asks: /^node$/, file: /\/@types\/node\// },
  { name: 'a browser', asks: /^(dom|webworker)/, file: /\/lib\.(dom|webworker)\./ },
]
type Settings = { compilerOptions: { lib?: string[]; types?: string[] }; files?: string[] }

const tsc = (...args: string[]) =>
  new Promise<{ ok: boolean; says: string }>((done, fail) => {
    const run = spawn('tsc', args, { stdio: ['ignore', 'pipe', 'inherit'] })
    let says = ''
    run.stdout.setEncoding('utf8').on('data', (text: string) => (says += text))
    run.on('error', fail).on('close', (code) => done({ ok: code === 0, says }))
  })

const look = async (project: string) => {
  const [settings, types] = await Promise.all([
    tsc('-p', project, '--showConfig'),
    tsc('-p', project, '--listFiles', '--pretty', 'false'),
  ])
  if (!settings.ok) return { files: [], problems: [`${project}: ${settings.says}`] }
  const { compilerOptions, files = [] }: Settings = JSON.parse(settings.says)
  const asked = [...(compilerOptions.lib ?? []), ...(compilerOptions.types ?? [])]
  const lines = types.says.split('\n').filter((line) => line !== '')
  const problems = lines.filter((line) => !isAbsolute(line))
  if (!types.ok && problems.length === 0) problems.push(`${project}: tsc failed`)
  // One import can bring in all of Node's types, for every file that is checked with it
  for (const { name, asks, file } of SURROUNDINGS) {
    if (!asked.some((one) => asks.test(one)) && lines.some((line) => file.test(line)))
      problems.push(
        `${project} does not ask for the types of ${name}, but an import or a reference brings them in. “tsc -p ${project} --explainFiles” says which`,
      )
  }
  // Only the files it names itself. One that is merely imported is seen with the wrong surroundings
  return { files: files.map((path) => normalize(join(dirname(project), path))), problems }
}

const own = globSync('packages/**/tsconfig.json', { exclude }).filter((path) => !PLAIN.test(path))
const results = await Promise.all([...own, 'scripts/tsconfig.json'].map(look))
const covered = new Set(results.flatMap(({ files }) => files))
const left = globSync('packages/**/*.{ts,tsx,mts,cts}', { exclude }).filter(
  (path) => !covered.has(path),
)
const problems = [
  ...results.flatMap((result) => result.problems),
  ...[...new Set(left.map((path) => dirname(path)))].map(
    (folder) =>
      `${folder}: no tsconfig.json covers its types. Give the package one that names what it runs in, like packages/parts/encryption/tsconfig.json`,
  ),
]
if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
