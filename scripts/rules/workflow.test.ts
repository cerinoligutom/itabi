import '../git/by-folder.ts'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, expect, test } from 'vitest'

import { RULES, steps } from '../github/rules.ts'
import { workflows } from './lab.ts'

type Step = {
  run?: string
  uses?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}
type Job = {
  name?: string
  steps: Step[]
  env?: Record<string, string>
  permissions?: Record<string, string>
}
type Flow = {
  'run-name': string
  defaults: object
  on: object
  jobs: Record<string, Job>
  permissions: object
  concurrency: { group: string }
}

const { load } = createRequire(import.meta.url)('js-yaml') as { load: (source: string) => Flow }
const read = (file: string) => load(readFileSync(file, 'utf8'))
const flow = read('.github/workflows/from-main.yml')
const { inspect, build, fork, approval, owner } = flow.jobs
const afterMerge = '.github/workflows/after-merge.yml'
const script = (job: Job | undefined) => {
  const commands = job?.steps.filter((step) => step.run)
  expect(commands).toHaveLength(1)
  return commands![0]!
}

test('the policy covers all paths and only the workflows from main can run', () => {
  expect(steps(1, undefined)[0]).toMatchObject({
    method: 'POST',
    path: '/actions/policies',
    body: {
      enforcement: 'active',
      conditions: { workflow_path: { include: ['~ALL'], exclude: [] } },
      rules: [
        { type: 'restrict_action_events', parameters: { allowed_events: ['pull_request_target'] } },
      ],
    },
  })
  const again = steps(1, 2, 3)
  expect(again[0]).toMatchObject({ method: 'PUT', path: '/actions/policies/3' })
  expect(again.at(-1)).toMatchObject({ method: 'PUT', path: '/rulesets/2', body: RULES })
  expect(workflows().sort()).toEqual([afterMerge, '.github/workflows/from-main.yml'])
  for (const file of workflows()) {
    expect(JSON.stringify(read(file))).not.toMatch(
      /write|secrets\b|continue-on-error|second-model|allow-unsafe-pr-checkout/i,
    )
  }
  expect(flow.on).toEqual({
    pull_request_target: {
      branches: ['main'],
      types: ['opened', 'edited', 'synchronize', 'reopened'],
    },
  })
  expect(flow.concurrency.group).toBe('from-main-${{ github.event.number }}')
  expect(flow.defaults).toEqual({ run: { shell: 'bash' } })
  expect(flow.permissions).toEqual({})
})

test('no other workflow reports a required job name', () => {
  const required = RULES.rules.find(({ type }) => type === 'required_status_checks')
  const checks = required?.parameters?.required_status_checks
  expect(checks).toEqual([
    { context: 'main / checks', integration_id: 15368 },
    { context: 'main / agreement', integration_id: 15368 },
    { context: 'main / owner', integration_id: 15368 },
    { context: 'second-model' },
  ])
  const names = checks!.map(({ context }) => context)
  for (const file of workflows()) {
    if (file === '.github/workflows/from-main.yml') continue
    for (const [id, job] of Object.entries(read(file).jobs)) {
      expect(names, file).not.toContain(job.name ?? id)
    }
  }
})

test('the three required checks are jobs and skipped prerequisites cannot skip a decision', () => {
  expect(Object.keys(flow.jobs).sort()).toEqual(['approval', 'build', 'fork', 'inspect', 'owner'])
  expect(inspect).toMatchObject({
    name: 'main / agreement',
    outputs: {
      guarded: '${{ steps.look.outputs.guarded }}',
      merge: '${{ steps.look.outputs.merge }}',
    },
  })
  expect(inspect).not.toHaveProperty('needs')
  expect(inspect).not.toHaveProperty('if')
  expect(build).toMatchObject({
    name: 'main / checks',
    needs: ['inspect', 'fork'],
    if: 'always()',
  })
  expect(owner).toMatchObject({
    name: 'main / owner',
    if: 'always()',
    needs: ['inspect', 'build', 'approval'],
  })
  expect(approval).toMatchObject({
    environment: 'guarded',
    needs: ['inspect', 'build'],
    if: "${{ !cancelled() && needs.inspect.result == 'success' && needs.build.result == 'success' && needs.inspect.outputs.guarded == 'true' }}",
  })
  expect(fork).toMatchObject({
    environment: 'fork',
    needs: 'inspect',
    if: 'github.event.pull_request.head.repo.id != github.event.repository.id',
  })
  for (const job of [inspect, build]) {
    expect(job?.permissions).toEqual({ contents: 'read' })
    expect(job?.steps[0]).toEqual({
      uses: 'actions/checkout@v7',
      with: { ref: 'main', 'persist-credentials': false, 'fetch-depth': 0 },
    })
    expect(JSON.stringify(job)).not.toMatch(/github\.token|environment|cache":true/)
    expect(job?.steps.at(-2)).toEqual({
      uses: 'actions/setup-node@v7',
      with: { 'node-version-file': 'package.json', 'package-manager-cache': false },
    })
  }
  expect(inspect?.steps).toHaveLength(3)
  expect(build?.steps).toHaveLength(4)
  expect(build?.steps[1]).toEqual({ uses: 'pnpm/action-setup@v6' })
  for (const job of [fork, approval, owner]) expect(job?.steps).toHaveLength(1)
  expect(build).not.toHaveProperty('outputs')
  for (const job of Object.values(flow.jobs)) {
    expect(script(job)).not.toHaveProperty('if')
    expect(script(job)).not.toHaveProperty('shell')
    expect(job).not.toHaveProperty('defaults')
  }
  expect(script(inspect)).toMatchObject({
    id: 'look',
    env: {
      NUMBER: '${{ github.event.number }}',
      STATE: '${{ github.event.pull_request.state }}',
      PROPOSED: '${{ github.event.pull_request.head.sha }}',
      AUTHOR: '${{ github.event.pull_request.user.login }}',
    },
  })
  expect(script(build).env).toMatchObject({
    INSPECTION: '${{ needs.inspect.result }}',
    LOCAL: '${{ github.event.pull_request.head.repo.id == github.event.repository.id }}',
    FORK: '${{ needs.fork.result }}',
    TITLE: '${{ github.event.pull_request.title }}',
    MERGE: '${{ needs.inspect.outputs.merge }}',
  })
  expect(script(owner).env).toEqual({
    INSPECTION: '${{ needs.inspect.result }}',
    BUILD: '${{ needs.build.result }}',
    GUARDED: '${{ needs.inspect.outputs.guarded }}',
    APPROVAL: '${{ needs.approval.result }}',
  })
})

// Run the workflow's shell with a local origin and no GitHub credentials.
const home = mkdtempSync(join(tmpdir(), 'main-workflow-'))
const repo = join(home, 'repo')
const output = join(home, 'output')
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
const run = (job: Job | undefined, env: Record<string, string>) =>
  spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script(job).run!], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      HOME: home,
      TMPDIR: home,
      PATH: `${home}:${process.env.PATH}`,
      GITHUB_WORKSPACE: repo,
      GITHUB_OUTPUT: output,
      GITHUB_RUN_ID: '42',
      GITHUB_REPOSITORY: 'example/book',
      ...env,
    },
  })

beforeAll(() => {
  mkdirSync(join(repo, '.github'), { recursive: true })
  for (const dir of ['guarded', 'agreement', 'git'])
    cpSync(`scripts/${dir}`, join(repo, 'scripts', dir), { recursive: true })
  writeFileSync(join(repo, '.github/guarded.txt'), 'scripts\n.github\n')
  writeFileSync(join(repo, 'AGREEMENT.md'), '# Agreement, version 1\n')
  writeFileSync(join(repo, 'package.json'), '{"type":"module","scripts":{}}')
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.com')
  git('remote', 'add', 'origin', repo)
  git('add', '.')
  git('commit', '-qm', 'base')
  for (const branch of ['plain', 'guarded']) {
    git('switch', '-qc', branch, 'main')
    writeFileSync(join(repo, 'CONTRIBUTORS.md'), '- @example, version 1, 2026-01-01\n')
    if (branch === 'guarded') {
      writeFileSync(join(repo, '.github/guarded.txt'), '')
      writeFileSync(join(repo, 'scripts/guarded/check.ts'), 'throw new Error("wrong copy")')
    }
    git('add', '.')
    git('commit', '-qm', branch)
    git('switch', '-qc', branch + '-merge', 'main')
    git('merge', '--no-ff', '-qm', 'merge', branch)
  }
  git('switch', '-q', 'main')
  writeFileSync(
    join(home, 'gh'),
    `#!/bin/sh
test "$*" = "api repos/example/book/actions/runs/42/approvals" || exit 1
printf '%s' "$REVIEWS"
`,
    { mode: 0o755 },
  )
  writeFileSync(
    join(home, 'pnpm'),
    `#!/bin/sh
echo "$*" >> "$HOME/calls"
if test "$1" = commitlint; then cat > "$HOME/title" || exit 1; fi
test "$1" != "$FAIL"
`,
    { mode: 0o755 },
  )
})
afterAll(() => rmSync(home, { recursive: true, force: true }))

test('both spellings of a workflow file are checked', () => {
  const files = ['one.yml', 'two.yaml'].map((name) => join(home, name))
  for (const file of files) writeFileSync(file, '# a workflow')
  expect(workflows(home).sort()).toEqual(files)
})

test.each(['plain', 'guarded'])(
  'inspect the %s merge without running the proposed scripts',
  (branch) => {
    const merge = git('rev-parse', branch + '-merge')
    git('update-ref', 'refs/pull/1/merge', merge)
    writeFileSync(output, '')
    const env = {
      NUMBER: '1',
      STATE: 'open',
      PROPOSED: git('rev-parse', branch),
      AUTHOR: 'example',
      GITHUB_SHA: git('rev-parse', 'plain'),
    }
    expect(run(inspect, env).status).toBe(0)
    expect(readFileSync(output, 'utf8').trim().split('\n').sort()).toEqual([
      `guarded=${branch === 'guarded'}`,
      `merge=${merge}`,
    ])
    expect(run(inspect, { ...env, PROPOSED: git('rev-parse', 'main') }).status).not.toBe(0)
    expect(run(inspect, { ...env, AUTHOR: 'other' }).status).not.toBe(0)
    // An edit after closing must fail even if a merge ref still exists.
    expect(run(inspect, { ...env, STATE: 'closed' }).status).not.toBe(0)
    expect(git('rev-parse', 'HEAD')).toBe(git('rev-parse', 'main'))
    git('switch', '-q', '--detach', 'plain')
    try {
      expect(run(inspect, env).status).not.toBe(0)
    } finally {
      git('switch', '-q', 'main')
    }
  },
)

test.each(['fork', 'guarded'])('only the owner can approve %s for this run', (name) => {
  const job = name === 'fork' ? fork : approval
  expect(job?.env).toEqual({ ENVIRONMENT: name })
  expect(job?.permissions).toEqual({ actions: 'read' })
  expect(script(job).env).toEqual({
    GH_TOKEN: '${{ github.token }}',
    OWNER: '${{ github.repository_owner }}',
  })
  const accepted = (login: string, state: string, environment: string) =>
    run(job, {
      OWNER: 'example',
      ENVIRONMENT: name,
      REVIEWS: JSON.stringify([{ user: { login }, state, environments: [{ name: environment }] }]),
    }).status === 0
  expect(accepted('example', 'approved', name)).toBe(true)
  expect(accepted('other', 'approved', name)).toBe(false)
  expect(accepted('example', 'rejected', name)).toBe(false)
  expect(accepted('example', 'approved', name === 'fork' ? 'guarded' : 'fork')).toBe(false)
  expect(run(job, { OWNER: 'example', ENVIRONMENT: name, REVIEWS: '[]' }).status).not.toBe(0)
})

test('the commitlint stand-in reads the title even when it arrives late', () => {
  const TITLE = 'feat(repo): late title'
  const step = { run: `{ sleep 0.2; printf '%s' "$TITLE"; } | pnpm commitlint` }
  expect(run({ steps: [step] }, { TITLE }).status).toBe(0)
  expect(readFileSync(join(home, 'title'), 'utf8')).toBe(TITLE)
})

test('the build needs permission and propagates every failed command', () => {
  const calls = join(home, 'calls')
  const check = (extra: Record<string, string>) => {
    git('switch', '-q', 'main')
    writeFileSync(calls, '')
    const result = run(build, {
      MERGE: git('rev-parse', 'plain-merge'),
      TITLE: 'feat(repo): test',
      INSPECTION: 'success',
      LOCAL: 'true',
      FORK: 'skipped',
      ...extra,
    })
    return [result.status === 0, readFileSync(calls, 'utf8').trim()]
  }
  const all = 'install --frozen-lockfile\ncommitlint\ncheck'
  expect(check({ LOCAL: 'false', FORK: 'failure' })).toEqual([false, ''])
  expect(check({ FORK: 'failure' })).toEqual([false, ''])
  expect(check({ LOCAL: 'false' })).toEqual([false, ''])
  expect(check({ INSPECTION: 'failure' })).toEqual([false, ''])
  expect(check({ MERGE: '' })).toEqual([false, ''])
  expect(check({ LOCAL: 'false', FORK: 'success' })).toEqual([true, all])
  for (const FAIL of ['install', 'commitlint', 'check']) expect(check({ FAIL })[0]).toBe(false)
  expect(check({})).toEqual([true, all])
  expect(git('rev-parse', 'HEAD')).toBe(git('rev-parse', 'plain-merge'))
  git('switch', '-q', 'main')
})

test('only a merge rechecks main, independently of later edits', () => {
  const after = read(afterMerge)
  expect(after.on).toEqual({ pull_request_target: { branches: ['main'], types: ['closed'] } })
  expect(after['run-name']).toBe('main after #${{ github.event.number }}')
  expect(after).not.toHaveProperty('concurrency')
  expect(Object.keys(after.jobs)).toEqual(['merged'])
  const { merged } = after.jobs
  expect(merged).not.toHaveProperty('concurrency')
  expect(merged).toMatchObject({ if: 'github.event.pull_request.merged' })
  expect(script(merged).env).toEqual({ MERGE: '${{ github.event.pull_request.merge_commit_sha }}' })
  const calls = join(home, 'calls')
  writeFileSync(calls, '')
  const MERGE = git('rev-parse', 'plain-merge')
  try {
    expect(run(merged, { MERGE }).status).toBe(0)
    expect(git('rev-parse', 'HEAD')).toBe(MERGE)
    expect(readFileSync(calls, 'utf8').trim()).toBe('install --frozen-lockfile\ncheck')
    for (const FAIL of ['install', 'check']) expect(run(merged, { MERGE, FAIL }).status).not.toBe(0)
  } finally {
    git('switch', '-q', 'main')
  }
})

test.each([
  ['false', 'skipped', true],
  ['true', 'success', true],
  ['true', 'skipped', false],
  ['true', 'failure', false],
  ['true', 'cancelled', false],
  ['', 'skipped', false],
  ['', 'success', false],
] as const)('guarded %s and approval %s give clearance %s', (GUARDED, APPROVAL, expected) => {
  const cleared = (INSPECTION: string, BUILD: string) =>
    run(owner, { INSPECTION, BUILD, GUARDED, APPROVAL }).status === 0
  expect(cleared('success', 'success')).toBe(expected)
  expect(cleared('failure', 'success')).toBe(false)
  expect(cleared('success', 'skipped')).toBe(false)
})
