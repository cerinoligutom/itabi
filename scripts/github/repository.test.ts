import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, onTestFinished, test } from 'vitest'

import { fromRemote, fromVariable } from './repository.ts'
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
const made = (...how: Parameters<typeof standIn>) => {
  const github = standIn(...how)
  onTestFinished(github.close)
  github.answer({
    user: '1\nexample',
    ...answersFor('repos/example/book'),
    ...answersFor('repos/{owner}/{repo}'),
    ...answersFor(OURS),
  })
  return github
}
type Case = {
  remotes?: Parameters<typeof standIn>[0]
  settings?: Record<string, string>
  env?: Record<string, string>
}

test.each<Case & { meant: string }>([
  { meant: 'by ssh', remotes: { origin: SSH } },
  { meant: 'by https', remotes: { origin: 'https://github.com/cerinoligutom/itabi' } },
  { meant: 'in capitals', remotes: { origin: 'git@github.com:Cerinoligutom/Itabi.git' } },
  { meant: 'above a fork', remotes: { origin: OTHER, upstream: SSH } },
  { meant: 'above a fork, in capitals', remotes: { origin: OTHER, Upstream: SSH } },
  { meant: 'beside another', remotes: { another: OTHER, origin: SSH } },
  // gh goes by where the folder fetches from
  {
    meant: 'with a fork to push to',
    remotes: { origin: SSH },
    settings: { 'remote.origin.pushurl': OTHER },
  },
  { meant: 'by the only remote', remotes: { another: SSH } },
  {
    meant: 'by a short form that git knows',
    remotes: { origin: 'gh:cerinoligutom/itabi' },
    settings: { 'url.git@github.com:.insteadOf': 'gh:' },
  },
  { meant: 'by GH_REPO', remotes: { origin: OTHER }, env: { GH_REPO: 'cerinoligutom/itabi' } },
  { meant: 'by an address in GH_REPO', remotes: {}, env: { GH_REPO: SSH } },
  { meant: 'with empty variables', env: { GH_REPO: '', GH_HOST: '' } },
  { meant: 'with its own host', env: { GH_HOST: 'GitHub.com' } },
])(
  'this repository, $meant: both scripts say so and ask for nothing else',
  ({ remotes = { origin: SSH }, settings, env }) => {
    for (const script of SCRIPTS) {
      const github = made(remotes, settings)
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
const LOCAL = 'github.com/cerinoligutom/itabi.git'
const ORIGIN = 'the remote “origin” of this folder'
const UNREAD =
  'has no address that passes here. If you do mean cerinoligutom/itabi, put GH_REPO=cerinoligutom/itabi before the command'
// The whole message is compared, so a password in it would show
test.each<Case & { what: string; says: string }>([
  {
    what: 'GH_REPO',
    says: 'GH_REPO names github.com/example/book',
    env: { GH_REPO: 'example/book' },
  },
  {
    what: 'a password in GH_REPO',
    says: 'GH_REPO is not OWNER/REPO',
    env: { GH_REPO: `https://someone:${PASSWORD}@github.com/cerinoligutom/itabi` },
  },
  {
    what: 'GH_HOST',
    says: 'GH_HOST names git.example.com',
    env: { GH_HOST: 'git.example.com', GH_REPO: 'cerinoligutom/itabi' },
  },
  {
    what: 'a password in GH_HOST',
    says: 'GH_HOST names something else',
    env: { GH_HOST: `someone:${PASSWORD}@other.invalid` },
  },
  {
    what: 'only a password in GH_HOST',
    says: 'GH_HOST names something else',
    env: { GH_HOST: PASSWORD },
  },
  {
    what: 'origin',
    says: `${ORIGIN} names github.com/example/book`,
    remotes: { origin: OTHER },
  },
  {
    what: 'a password in origin',
    says: `${ORIGIN} ${UNREAD}`,
    remotes: { origin: `https://someone:${PASSWORD}@github.com/example/book.git` },
  },
  {
    what: 'a password in the name of a remote',
    says: `the remote of this folder ${UNREAD}`,
    remotes: { [`https://someone:${PASSWORD}@example.com`]: LOCAL },
  },
  { what: 'a folder with that name', says: `${ORIGIN} ${UNREAD}`, remotes: { origin: LOCAL } },
  {
    what: 'an address that looks like a list of remotes',
    says: `${ORIGIN} ${UNREAD}`,
    remotes: { origin: `local\nupstream\t${LOCAL} (fetch)\nextra` },
  },
  {
    what: 'a second line in the address',
    says: `${ORIGIN} ${UNREAD}`,
    remotes: { origin: `${SSH}\n` },
  },
  { what: 'two addresses', says: `${ORIGIN} ${UNREAD}`, remotes: { origin: [SSH, OTHER] } },
  {
    what: 'an address that git replaces',
    says: `${ORIGIN} ${UNREAD}`,
    remotes: { origin: 'https://github.com/cerinoligutom/itabi' },
    settings: { 'url.https://git.example.com/.insteadOf': 'https://github.com/' },
  },
  // gh takes these before origin
  {
    what: 'upstream',
    says: 'the remote “upstream” of this folder names github.com/example/book',
    remotes: { origin: SSH, github: SSH, UpStream: OTHER },
  },
  {
    what: 'github',
    says: 'the remote “github” of this folder names github.com/example/book',
    remotes: { origin: SSH, github: OTHER },
  },
  {
    what: 'one of two that may come first',
    says: 'this folder has several remotes, and none comes first',
    remotes: { origin: SSH, Origin: OTHER },
  },
  {
    what: 'one of two with other names',
    says: 'this folder has several remotes, and none comes first',
    remotes: { one: SSH, two: OTHER },
  },
  { what: 'no remote', says: 'git names no remote for this folder', remotes: {} },
  {
    what: 'a folder that git does not read',
    says: 'git names no remote for this folder',
    settings: { 'core.repositoryFormatVersion': '99' },
  },
  { what: 'an empty address', says: `${ORIGIN} ${UNREAD}`, remotes: { origin: '' } },
  {
    what: 'only an address to push to',
    says: `${ORIGIN} ${UNREAD}`,
    remotes: {},
    settings: { 'remote.origin.pushurl': SSH },
  },
])(
  'another repository, $what: both scripts refuse before they ask anything',
  ({ says, remotes = { origin: SSH }, settings, env }) => {
    for (const script of SCRIPTS) {
      const github = made(remotes, settings)
      const { status, stdout, stderr } = github.run(script, env)
      expect(github.calls()).toEqual([])
      expect({ status, stdout, stderr }).toEqual({
        status: 1,
        stdout: '',
        stderr: `Nothing was read or changed. This is only for github.com/cerinoligutom/itabi, but ${says}\n`,
      })
    }
  },
  LIMIT,
)

const OUR = 'cerinoligutom/itabi'
const FULL = [
  `git@github.com:${OUR}`,
  `ssh://git@github.com/${OUR}`,
  `https://github.com/${OUR}`,
].flatMap((address) => [address, `${address}.git`])

test('only the full forms pass for a remote, and the short ones as well for GH_REPO', () => {
  for (const text of FULL)
    expect([text, fromRemote(text), fromVariable(text)]).toEqual([text, OUR, OUR])
  for (const text of [OUR, `${OUR}.git`, `github.com/${OUR}`, `github.com/${OUR}.git`])
    expect([text, fromRemote(text), fromVariable(text)]).toEqual([text, undefined, OUR])
})

test.each([
  ...FULL.flatMap((text) => [
    ` ${text}`,
    `${text} `,
    `${text}\n`,
    `\n${text}`,
    `${text}\r`,
    `${text}\0`,
  ]),
  ...FULL.flatMap((text) => [
    `${text}/`,
    `${text}?a`,
    `${text}#a`,
    `${text}%2e`,
    `${text}\n${text}`,
  ]),
  // Another port, also the usual ones
  ...['8080', '443', '22', ''].flatMap((port) => [
    `github.com:${port}/${OUR}`,
    `https://github.com:${port}/${OUR}`,
    `ssh://git@github.com:${port}/${OUR}`,
  ]),
  // Somebody else before the host, or a host that only looks like it
  `https://someone@github.com/${OUR}`,
  `https://github.com@example.com/${OUR}`,
  `https://example.com/github.com/${OUR}`,
  `https://github.com.example.com/${OUR}`,
  `https://github.com./${OUR}`,
  `https://www.github.com/${OUR}`,
  `git@github.com.example.com:${OUR}`,
  `someone@github.com:${OUR}`,
  `github.com:${OUR}`,
  `git@example.com:${OUR}`,
  `git.example.com/${OUR}`,
  // Another way to get there, or a folder
  `http://github.com/${OUR}`,
  `git://github.com/${OUR}`,
  `HTTPS://github.com/${OUR}`,
  `ext::ssh git@github.com ${OUR}`,
  `file://github.com/${OUR}`,
  `/made-up/github.com/${OUR}`,
  `./${OUR}`,
  `../${OUR}`,
  `~/${OUR}`,
  `C:\\${OUR}`,
  // Not one owner and one name
  `https://github.com//${OUR}`,
  `git@github.com:/${OUR}`,
  `https://github.com/../${OUR}`,
  `https://github.com/example/../${OUR}`,
  'https://github.com/cerinoligutom%2Fitabi',
  `https://github.com/${OUR}/settings`,
  'cerinoligutom',
  'cerinoligutom/',
  '/itabi',
  'cerinoligutom\\itabi',
  // Letters that only look the same, or turn into others when made small
  'cerinoligutom/\u0456tabi',
  'cerinoligutom/\u0130tabi',
  `\u200b${OUR}`,
  '',
  '.',
])('%j passes neither for a remote nor for GH_REPO', (text) => {
  expect([fromRemote(text), fromVariable(text)]).toEqual([undefined, undefined])
})

test('another name stays another name', () => {
  for (const name of ['cerinoligutom/itabi-2', 'cerinoligutom/itab', 'x-cerinoligutom/itabi'])
    expect(fromRemote(`git@github.com:${name}.git`)).toBe(name)
  // Only one ending goes
  expect(fromVariable(`${OUR}.git.git`)).toBe(`${OUR}.git`)
})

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
