// The scope is a folder, so a new feature brings its own
import { readdirSync } from 'node:fs'

const folders = (path) =>
  readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .map((entry) => entry.name)

export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        ...folders('apps'),
        ...folders('packages'),
        ...folders('packages/features'),
        ...folders('packages/parts'),
        'repo',
        'deps',
      ],
    ],
    'scope-empty': [2, 'never'],
    // A body is written for people, so a long line in it is fine
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
}
