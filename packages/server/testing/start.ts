// Starts the database of this worktree before the tests of the server run
import type { TestProject } from 'vitest/node'

import { startDatabase, worktree } from '../../../scripts/worktree/database.ts'

declare module 'vitest' {
  interface ProvidedContext {
    database: Awaited<ReturnType<typeof startDatabase>> | { missing: string }
  }
}

// Without one, only the tests that ask for it fail. An error thrown here would stop all the others too
export default async (project: TestProject) =>
  project.provide(
    'database',
    await startDatabase(worktree()).catch((error: Error) => ({ missing: error.message })),
  )
