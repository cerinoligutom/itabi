// Run by the owner, never by an agent: node scripts/github/apply.ts        shows every step
//                                      node scripts/github/apply.ts --go   does them. It can be run again at any time
import { execFileSync } from 'node:child_process'

// gh asks git which repository this is
import '../git/by-folder.ts'
import { POLICY, RULES, steps } from './rules.ts'

const gh = (args: string[], body?: unknown) =>
  execFileSync(
    'gh',
    [
      'api',
      '-H',
      'X-GitHub-Api-Version: 2026-03-10',
      ...args,
      ...(body === undefined ? [] : ['--input', '-']),
    ],
    {
      encoding: 'utf8',
      input: body === undefined ? undefined : JSON.stringify(body),
      stdio: [body === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    },
  )

const go = process.argv.includes('--go')
const repo = 'repos/{owner}/{repo}'
const [owner, login] = gh(['user', '--jq', '.id, .login']).trim().split('\n')
if (gh([repo, '--jq', '.permissions.admin']).trim() !== 'true') {
  console.error(
    `${login} may not change the settings of this repository. Sign in as its owner: gh auth login`,
  )
  process.exit(1)
}
const found = gh([
  `${repo}/rulesets`,
  '--jq',
  `.[] | select(.name == "${RULES.name}") | .id`,
]).trim()

const policy = gh([
  `${repo}/actions/policies?has_parents=false&per_page=50`,
  '--paginate',
  '--jq',
  `.policies[] | select(.name == "${POLICY.name}") | .id`,
]).trim()

let refused = 0
for (const { what, method, path, body } of steps(
  Number(owner),
  found ? Number(found) : undefined,
  policy ? Number(policy) : undefined,
)) {
  if (go) {
    try {
      gh(['--method', method, repo + path], body ?? {})
    } catch (error) {
      refused++
      console.log(
        `REFUSED  ${what}\n         ${String((error as { stderr?: string }).stderr).trim()}`,
      )
      if (path.startsWith('/actions/policies')) break
      if (path.startsWith('/environments/') || path.startsWith('/rulesets')) {
        console.error(
          'The policy is active, but not every rule is set. Merge nothing, fix the refused step ' +
            'and run again. See docs/setting-up.md.',
        )
        break
      }
      continue
    }
  }
  console.log(`${go ? 'done ' : 'would'}    ${what}`)
}
if (!go) console.log('\nNothing was changed. Add --go to do it')
process.exit(refused ? 1 : 0)
