import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, onTestFinished, test } from 'vitest'

import { POLICY, RULES } from './rules.ts'
import { OURS, standIn } from './stand-in.ts'

const SSH = 'git@github.com:cerinoligutom/itabi.git'
const OTHER = 'https://github.com/example/book.git'
const SCRIPTS = ['apply', 'compare'] as const
// Each test starts many programs, and GitHub's computers need up to six times as long
const LIMIT = 60_000

// Everything is answered, also for the other repository, so that only a refusal keeps a script from asking
const answersFor = (repo: string) => ({
  [repo]: 'true',
  [`${repo}/rulesets`]: [[{ id: 7, name: RULES.name }]],
  [`${repo}/rulesets/7`]: [RULES],
  [`${repo}/actions/policies`]: [{ policies: [{ id: 8, name: POLICY.name }] }],
  [`${repo}/actions/policies/8`]: [POLICY],
})
const made = (remotes: Record<string, string>) => {
  const github = standIn(remotes)
  onTestFinished(github.close)
  github.answer({
    user: '1\nexample',
    ...answersFor('repos/example/book'),
    ...answersFor('repos/{owner}/{repo}'),
    ...answersFor(OURS),
  })
  return github
}

test.each<{ meant: string; remotes?: Record<string, string>; env?: Record<string, string> }>([
  { meant: 'by ssh', remotes: { origin: SSH } },
  { meant: 'by https', remotes: { origin: 'https://github.com/cerinoligutom/itabi' } },
  { meant: 'by ssh://', remotes: { origin: 'ssh://git@github.com:22/cerinoligutom/itabi.git' } },
  { meant: 'in capitals', remotes: { origin: 'https://GitHub.com/Cerinoligutom/Itabi.git' } },
  { meant: 'above a fork', remotes: { origin: OTHER, upstream: SSH } },
  { meant: 'beside another', remotes: { another: OTHER, origin: SSH } },
  { meant: 'by GH_REPO', remotes: { origin: OTHER }, env: { GH_REPO: 'cerinoligutom/itabi' } },
  { meant: 'by an address in GH_REPO', remotes: {}, env: { GH_REPO: SSH } },
  { meant: 'with empty variables', env: { GH_REPO: '', GH_HOST: '' } },
  { meant: 'with its own host', env: { GH_HOST: 'github.com' } },
])(
  'this repository, $meant: both scripts say so and ask for nothing else',
  ({ remotes = { origin: SSH }, env }) => {
    for (const script of SCRIPTS) {
      const github = made(remotes)
      const { status, lines, stderr } = github.run(script, env)
      expect({ status, first: lines[0], stderr }).toEqual({
        status: 0,
        first: 'For github.com/cerinoligutom/itabi',
        stderr: '',
      })
      const calls = github.calls().map(({ args }) => args)
      expect(calls).toHaveLength(4)
      for (const [command, flag, host, ...args] of calls) {
        expect([command, flag, host]).toEqual(['api', '--hostname', 'github.com'])
        const path = args.find((arg) => arg === 'user' || arg.startsWith('repos/'))
        expect(path === 'user' || `${path}/`.startsWith(`${OURS}/`)).toBe(true)
      }
    }
  },
  LIMIT,
)

const PASSWORD = 'made-up-password'
test.each<{ says: string; remotes?: Record<string, string>; env?: Record<string, string> }>([
  { says: 'GH_REPO names github.com/example/book', env: { GH_REPO: 'example/book' } },
  { says: 'GH_REPO names github.com/example/book', env: { GH_REPO: OTHER } },
  // gh ignores the host here
  {
    says: 'GH_REPO names git.example.com/cerinoligutom/itabi',
    env: { GH_REPO: 'git.example.com/cerinoligutom/itabi' },
  },
  { says: 'GH_REPO names something else', env: { GH_REPO: 'itabi' } },
  { says: 'GH_HOST names git.example.com', env: { GH_HOST: 'git.example.com' } },
  {
    says: 'GH_HOST names git.example.com',
    env: { GH_HOST: 'git.example.com', GH_REPO: 'cerinoligutom/itabi' },
  },
  {
    says: 'the remote “origin” of this folder names github.com/example/book',
    remotes: { origin: `https://someone:${PASSWORD}@github.com/example/book.git` },
  },
  {
    says: 'the remote “origin” of this folder names something else',
    remotes: { origin: `https://someone:${PASSWORD}@@github.com/example/book.git` },
  },
  {
    says: 'the remote “origin” of this folder names github.com/cerinoligutom/itabi-2',
    remotes: { origin: 'git@github.com:cerinoligutom/itabi-2.git' },
  },
  {
    says: 'the remote “origin” of this folder names example.com/cerinoligutom/itabi',
    remotes: { origin: 'https://example.com/cerinoligutom/itabi.git' },
  },
  {
    says: 'the remote “origin” of this folder names something else',
    remotes: { origin: '/made-up/github.com/cerinoligutom/itabi' },
  },
  {
    says: 'the remote “origin” of this folder names something else',
    remotes: { origin: 'cerinoligutom/itabi' },
  },
  // gh takes these before origin
  {
    says: 'the remote “upstream” of this folder names github.com/example/book',
    remotes: { origin: SSH, github: SSH, upstream: OTHER },
  },
  {
    says: 'the remote “github” of this folder names github.com/example/book',
    remotes: { origin: SSH, github: OTHER },
  },
  { says: 'this folder names no repository on GitHub', remotes: {} },
])(
  'another repository, $says: both scripts refuse before they ask anything',
  ({ says, remotes = { origin: SSH }, env }) => {
    for (const script of SCRIPTS) {
      const github = made(remotes)
      const { status, stdout, stderr } = github.run(script, env)
      expect(github.calls()).toEqual([])
      expect({ status, stdout, stderr }).toEqual({
        status: 1,
        stdout: '',
        stderr: `Nothing was read or changed. This is only for github.com/cerinoligutom/itabi, but ${says}\n`,
      })
      expect(stderr).not.toContain(PASSWORD)
    }
  },
  LIMIT,
)

test.each(SCRIPTS)(
  '%s goes by its folder, not by GIT_DIR',
  (script) => {
    const ours = made({ origin: SSH })
    const astray = { GIT_DIR: join(ours.other('other', { origin: OTHER }), '.git') }
    expect(ours.run(script, astray).status).toBe(0)
    expect(ours.calls().map(({ GIT_DIR }) => GIT_DIR)).toEqual(Array(4).fill(undefined))

    const theirs = made({ origin: OTHER })
    const back = { GIT_DIR: join(theirs.other('other', { origin: SSH }), '.git') }
    expect(theirs.run(script, back).status).toBe(1)
    expect(theirs.calls()).toEqual([])
  },
  LIMIT,
)

// What apply.ts writes with --go cannot be tried, not even here, so nothing may leave the choice to gh
test('no script here lets gh fill in the repository', () => {
  const scripts = readdirSync(import.meta.dirname).filter((name) => !name.endsWith('.test.ts'))
  expect(scripts).toContain('apply.ts')
  for (const name of scripts)
    expect(readFileSync(join(import.meta.dirname, name), 'utf8')).not.toMatch(
      /(?<!\$)\{(owner|repo)\}/,
    )
})
