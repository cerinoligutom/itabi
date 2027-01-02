import { configDefaults, defineConfig } from 'vitest/config'

// Before any test starts, and for all that the tests start themselves
import './scripts/git/by-folder.ts'

const DOCKER = ['packages/server/**/*.test.ts', 'scripts/worktree/database.test.ts']

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'all others',
          include: ['{apps,packages,scripts}/**/*.test.ts'],
          // The rules have a run of their own, because each of them starts a whole tool
          exclude: [...configDefaults.exclude, 'scripts/rules/**', ...DOCKER],
        },
      },
      {
        // These fail without Docker, and are not skipped
        test: {
          name: 'with Docker',
          include: DOCKER,
          globalSetup: 'packages/server/testing/start.ts',
        },
      },
    ],
  },
})
