// Compares the rules on GitHub with rules.ts. It only reads: node scripts/github/compare.ts
import { execFileSync } from 'node:child_process'

// gh asks git which repository this is
import '../git/by-folder.ts'
import { differences } from './differences.ts'
import { POLICY, RULES } from './rules.ts'

type Named = { id: number; name: string }

// Without a method or a field, gh api only reads
const read = <T>(path: string, ...args: string[]) =>
  JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '-H',
        'X-GitHub-Api-Version: 2026-03-10',
        `repos/{owner}/{repo}/${path}`,
        '--paginate',
        '--slurp',
        ...args,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    ),
  ) as T[]

const places = [
  {
    path: 'rulesets',
    wanted: RULES,
    found: read<Named[]>('rulesets?per_page=100').flat(),
  },
  {
    path: 'actions/policies',
    wanted: POLICY,
    found: read<{ policies: Named[] }>('actions/policies?per_page=50').flatMap(
      ({ policies }) => policies,
    ),
  },
]

const lines = places.flatMap(({ path, wanted, found }) => {
  const same = found.filter(({ name }) => name === wanted.name)
  return [
    ...(same.length ? [] : [`${path}: “${wanted.name}” is missing on GitHub`]),
    ...found
      .filter((one) => one !== same[0])
      .map(({ id, name }) => `${path}: “${name}” (${id}) is not in the script`),
    ...same
      .slice(0, 1)
      .flatMap(({ id }) =>
        differences(wanted, read(`${path}/${id}`)[0]).map((line) => `${wanted.name}: ${line}`),
      ),
  ]
})
console.log(lines.join('\n') || 'The rules on GitHub are the ones in the script')
process.exit(lines.length ? 1 : 0)
