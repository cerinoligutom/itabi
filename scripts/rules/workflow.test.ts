import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { expect, test } from 'vitest'

import { RULES, steps } from '../github/rules.ts'

const workflow = () => readFileSync('.github/workflows/from-main.yml', 'utf8')
const job = (name: string) =>
  workflow()
    .split(`\n  ${name}:\n`)[1]
    ?.split(/\n  \w+:\n/)[0] ?? ''

test('only events whose workflow comes from main can run, including in new workflow files', () => {
  const policy = steps(1, undefined).find(({ path }) => path === '/actions/policies')
  expect(policy?.body).toMatchObject({
    enforcement: 'active',
    conditions: { workflow_path: { include: ['~ALL'], exclude: [] } },
    rules: [
      { type: 'restrict_action_events', parameters: { allowed_events: ['pull_request_target'] } },
    ],
  })
  expect(workflow()).toContain('on:\n  pull_request_target:\n    branches: [main]')
  expect(workflow()).toContain('types: [opened, edited, synchronize, reopened, closed]')
  expect(workflow()).not.toMatch(/secrets\.|allow-unsafe-pr-checkout|continue-on-error/)
})

test('the owner can reapply the policy before requiring all three results and the separate sign-off', () => {
  const again = steps(1, 2, 3)
  expect(again[0]).toMatchObject({ method: 'PUT', path: '/actions/policies/3' })
  expect(again.at(-1)).toMatchObject({ method: 'PUT', path: '/rulesets/2', body: RULES })
  const required = RULES.rules.find(({ type }) => type === 'required_status_checks')
  expect(required?.parameters?.required_status_checks).toEqual([
    { context: 'main / checks', integration_id: 15368 },
    { context: 'main / agreement', integration_id: 15368 },
    { context: 'main / owner', integration_id: 15368 },
    { context: 'second-model' },
  ])
  expect(job('start')).toContain('for name in checks agreement owner')
  expect(job('start')).toContain('name="main / $name"')
})

test('main inspects the proposed merge without checking out the change', () => {
  const inspect = job('inspect')
  expect(inspect).toContain('ref: ${{ github.sha }}')
  expect(inspect).toContain('git rev-parse "$merge^1"')
  expect(inspect).toContain('git rev-parse "$merge^2"')
  expect(inspect).toContain('node scripts/guarded/check.ts "$GITHUB_SHA" "$merge"')
  expect(inspect).toContain('node "$GITHUB_WORKSPACE/scripts/agreement/check.ts"')
  expect(inspect).not.toMatch(/git (checkout|switch)|pnpm|: write/)
})

test('the build gets no credentials and cannot publish its own result', () => {
  expect(workflow()).toContain('\npermissions: {}\n')
  expect(job('build')).toContain('sudo -u candidate env -i')
  expect(job('build')).toContain('persist-credentials: false')
  expect(job('build')).not.toMatch(/: write|github.token|environment:|outputs:/)
  for (const name of ['start', 'finish']) {
    expect(job(name)).toContain('checks: write')
    expect(job(name)).not.toMatch(/uses:|git fetch|pnpm/)
  }
  expect(job('start')).toContain('head_sha=${{ github.event.pull_request.head.sha }}')
  expect(job('finish')).toContain('needs.build.result')
  expect(job('finish')).toContain('needs.inspect.result')
})

test('only explicit clearance or a verified approval for this run clears the owner check', () => {
  expect(job('owner')).toContain('environment: guarded')
  expect(job('owner')).toContain('github.run_id')
  expect(job('owner')).toContain('github.repository_owner')
  expect(job('owner')).toContain('.state == "approved"')
  expect(job('owner')).toContain('.environments[].name == "guarded"')
  expect(job('owner')).toContain('grep -ixF "$OWNER"')
  expect(job('finish')).toContain('GUARDED: ${{ needs.inspect.outputs.guarded }}')
  expect(job('finish')).toContain('APPROVAL: ${{ needs.owner.result }}')
  expect(job('finish')).toContain('finish "${{ needs.start.outputs.owner }}" "$OWNER"')
})

test.each([
  ['true', 'false', 'skipped', 'true'],
  ['true', 'true', 'success', 'true'],
  ['true', 'true', 'skipped', 'false'],
  ['true', 'true', 'failure', 'false'],
  ['true', 'true', 'cancelled', 'false'],
  ['true', '', 'skipped', 'false'],
  ['false', 'false', 'skipped', 'false'],
])(
  'inspection %s, guarded %s, approval %s gives clearance %s',
  (AGREEMENT, GUARDED, APPROVAL, expected) => {
    const decision = job('finish').match(/case "[^\n]+ in\n[\s\S]*?esac/)?.[0]
    expect(decision).toBeDefined()
    expect(
      execFileSync('bash', ['-euc', `${decision}\nprintf %s "$OWNER"`], {
        env: { AGREEMENT, GUARDED, APPROVAL },
        encoding: 'utf8',
      }),
    ).toBe(expected)
  },
)
