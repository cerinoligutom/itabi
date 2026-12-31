// Run by the owner, with his own login: node scripts/github/apply.ts        shows every step
//                                       node scripts/github/apply.ts --go   does them. It can be run again at any time
import { execFileSync } from 'node:child_process'

import { RULES, steps } from './rules.ts'

const gh = (args: string[], body?: unknown) =>
  execFileSync('gh', ['api', ...args, ...(body === undefined ? [] : ['--input', '-'])], {
    encoding: 'utf8',
    input: body === undefined ? undefined : JSON.stringify(body),
    stdio: [body === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  })

const go = process.argv.includes('--go')
const repo = 'repos/{owner}/{repo}'
const [owner, login] = gh(['user', '--jq', '.id, .login']).trim().split('\n')
if (gh([repo, '--jq', '.permissions.admin']).trim() !== 'true') {
  console.error(
    `${login} may not change the settings here. Is GH_TOKEN set? Run this outside Orca, with your own login`,
  )
  process.exit(1)
}
const found = gh([
  `${repo}/rulesets`,
  '--jq',
  `.[] | select(.name == "${RULES.name}") | .id`,
]).trim()

let refused = 0
for (const { what, method, path, body } of steps(
  Number(owner),
  found ? Number(found) : undefined,
)) {
  if (go) {
    try {
      gh(['--method', method, repo + path], body ?? {})
    } catch (error) {
      refused++
      console.log(
        `REFUSED  ${what}\n         ${String((error as { stderr?: string }).stderr).trim()}`,
      )
      continue
    }
  }
  console.log(`${go ? 'done ' : 'would'}    ${what}`)
}
if (!go) console.log('\nNothing was changed. Add --go to do it')
process.exit(refused ? 1 : 0)
