import { expect, test } from 'vitest'

import { guarded, read } from './guarded.ts'

const paths = read('# a comment\n\npackages/core\n**/AGENTS.md\nLICENSE\n')

test('comments and empty lines are no paths', () => {
  expect(paths).toEqual(['packages/core', '**/AGENTS.md', 'LICENSE'])
})

test('a folder counts with all that is in it, and nothing beside it', () => {
  expect(guarded(paths, ['packages/core/money.ts', 'packages/core/deep/down.ts'])).toHaveLength(2)
  expect(
    guarded(paths, ['packages/core-extras/a.ts', 'apps/packages/core/a.ts', 'LICENSE.md']),
  ).toEqual([])
})

test('a name counts in every folder', () => {
  const files = ['AGENTS.md', 'apps/web/AGENTS.md', 'packages/parts/sync/AGENTS.md']
  expect(guarded(paths, files)).toEqual(files)
  expect(guarded(paths, ['docs/MY-AGENTS.md'])).toEqual([])
})
