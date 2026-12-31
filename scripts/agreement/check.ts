// On GitHub, for each pull request: AUTHOR=handle node scripts/agreement/check.ts
import { readFileSync } from 'node:fs'

import { accepted, versionOf } from './agreement.ts'

const author = process.env.AUTHOR ?? ''
const version = versionOf(readFileSync('AGREEMENT.md', 'utf8'))

if (!accepted(readFileSync('CONTRIBUTORS.md', 'utf8'), author, version)) {
  console.error(
    `@${author} has not accepted the contributor agreement yet.\n` +
      `Read AGREEMENT.md. If you agree, add this line to CONTRIBUTORS.md in this pull request:\n` +
      `- @${author}, version ${version}, ${new Date().toISOString().slice(0, 10)}`,
  )
  process.exit(1)
}
console.log(`@${author} has accepted version ${version}`)
