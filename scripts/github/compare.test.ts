import '../git/by-folder.ts'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, expect, test } from 'vitest'

import { differences } from './differences.ts'
import { POLICY, RULES } from './rules.ts'

const about = { id: 7, node_id: 'x', source: 'example/book', created_at: '2026-01-01', _links: {} }
const copy = () => structuredClone(RULES) as typeof RULES & Record<string, unknown>
const settings = (rules: typeof RULES, type: string) =>
  rules.rules.find((rule) => rule.type === type)!.parameters as Record<string, unknown>

let home = ''
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'compare-'))
  // Stands in for GitHub: it notes each call, and answers from a file
  writeFileSync(
    join(home, 'gh'),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(${JSON.stringify(join(home, 'calls'))}, JSON.stringify(args) + '\\n')
const path = args.find((arg) => arg.startsWith('repos/')).replace('repos/{owner}/{repo}/', '')
const answer = JSON.parse(readFileSync(${JSON.stringify(join(home, 'answers'))}, 'utf8'))[path.split('?')[0]]
if (!answer) process.exit(1)
console.log(JSON.stringify(answer))
`,
    { mode: 0o755 },
  )
})
afterEach(() => rmSync(home, { recursive: true }))

const compare = (rules: object, pages: object[][] = [[{ id: 7, name: RULES.name }]]) => {
  writeFileSync(
    join(home, 'answers'),
    JSON.stringify({
      rulesets: pages,
      'rulesets/7': [{ ...about, ...rules }],
      'actions/policies': [{ policies: [{ id: 8, name: POLICY.name }] }],
      'actions/policies/8': [{ ...about, target: 'actions', ...POLICY }],
    }),
  )
  const { status, stdout } = spawnSync('node', ['scripts/github/compare.ts'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${home}:${process.env.PATH}` },
  })
  return { status, lines: stdout.trim().split('\n') }
}

test('the same rules pass, and the comparison only reads', () => {
  expect(compare(RULES)).toEqual({
    status: 0,
    lines: ['The rules on GitHub are the ones in the script'],
  })
  const calls = readFileSync(join(home, 'calls'), 'utf8').trim().split('\n')
  const call = (path: string) => [
    'api',
    '-H',
    'X-GitHub-Api-Version: 2026-03-10',
    `repos/{owner}/{repo}/${path}`,
    '--paginate',
    '--slurp',
  ]
  // Any method or field on top of these could write
  expect(calls.map((line) => JSON.parse(line) as string[])).toEqual([
    call('rulesets?per_page=100'),
    call('actions/policies?per_page=50'),
    call('rulesets/7'),
    call('actions/policies/8'),
  ])
})

test('a setting that the script does not know is named', () => {
  const rules = copy()
  settings(rules, 'pull_request').made_up_setting = true
  expect(compare(rules)).toEqual({
    status: 1,
    lines: [
      'main: rules → pull_request → parameters → made_up_setting is not in the script. GitHub has true',
    ],
  })
})

test('rules that are missing or that the script does not know are named, on every page', () => {
  expect(compare(RULES, [[{ id: 7, name: RULES.name }], [{ id: 9, name: 'other' }]])).toEqual({
    status: 1,
    lines: ['rulesets: “other” (9) is not in the script'],
  })
  expect(compare(RULES, [[]])).toEqual({
    status: 1,
    lines: ['rulesets: “main” is missing on GitHub'],
  })
})

test('when GitHub does not answer, nothing is called the same', () => {
  writeFileSync(join(home, 'answers'), '{}')
  const { status, stdout } = spawnSync('node', ['scripts/github/compare.ts'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${home}:${process.env.PATH}` },
  })
  expect(status).not.toBe(0)
  expect(stdout).toBe('')
})

test('the order of a list means nothing', () => {
  const rules = copy()
  rules.rules.reverse()
  ;(settings(rules, 'required_status_checks').required_status_checks as object[]).reverse()
  expect(differences(RULES, { ...about, ...rules })).toEqual([])
})

test('another value, a missing rule, one more rule and a second check of one name are named', () => {
  const rules = copy()
  settings(rules, 'pull_request').required_approving_review_count = 1
  rules.rules = rules.rules.filter(({ type }) => type !== 'deletion')
  rules.rules.push({ type: 'creation' })
  rules.bypass_actors.push({ actor_type: 'DeployKey' } as never)
  ;(settings(rules, 'required_status_checks').required_status_checks as object[]).push({
    context: 'second-model',
    integration_id: 1,
  })
  expect(differences(RULES, rules).sort()).toEqual([
    'bypass_actors → {"actor_type":"DeployKey"} is not in the script. GitHub has {"actor_type":"DeployKey"}',
    'rules → creation is not in the script. GitHub has {"type":"creation"}',
    'rules → deletion is missing on GitHub',
    'rules → pull_request → parameters → required_approving_review_count is 1 on GitHub and 0 in the script',
    'rules → required_status_checks → parameters → required_status_checks → second-model (2) is not in the script. GitHub has {"context":"second-model","integration_id":1}',
  ])
})

test('only what describes the rules as a whole is left out', () => {
  expect(differences({ rules: [] }, { ...about, rules: [], surprise: 1 })).toEqual([
    'surprise is not in the script. GitHub has 1',
  ])
  expect(differences({ inner: {} }, { inner: { source: 'x' } })).toEqual([
    'inner → source is not in the script. GitHub has "x"',
  ])
  expect(differences({ target: 'branch' }, { target: 'tag' })).toHaveLength(1)
})

// gh asks git for the repository. This one answers nothing, so neither script gets further than its first question
test.each(['compare', 'apply'])('%s means the repository of its folder, not of GIT_DIR', (name) => {
  const gh = '#!/bin/sh\necho "GIT_DIR=$GIT_DIR" >> "$0.saw"\nexit 1\n'
  writeFileSync(join(home, 'gh'), gh, { mode: 0o755 })
  spawnSync('node', [`scripts/github/${name}.ts`], {
    env: { ...process.env, PATH: `${home}:${process.env.PATH}`, GIT_DIR: '/nowhere' },
  })
  expect(readFileSync(join(home, 'gh.saw'), 'utf8')).toBe('GIT_DIR=\n')
})
