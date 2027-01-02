// Starts the database of this worktree before the tests of the server run
import type { TestProject } from 'vitest/node'

import { startDatabase } from '../../../scripts/worktree/database.ts'

declare module 'vitest' {
  interface ProvidedContext {
    database: { url: string } | { missing: string }
  }
}

// Without one, only these tests fail. An error thrown here would stop all the others too
export default async (project: TestProject) =>
  project.provide(
    'database',
    await startDatabase().then(
      (url) => ({ url }),
      (error: Error) => ({ missing: error.message }),
    ),
  )
