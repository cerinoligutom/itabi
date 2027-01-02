import { configDefaults, defineConfig } from 'vitest/config'

const SERVER = 'packages/server/**/*.test.ts'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'all others',
          include: ['{apps,packages,scripts}/**/*.test.ts'],
          // The rules have a run of their own, because each of them starts a whole tool
          exclude: [...configDefaults.exclude, 'scripts/rules/**', SERVER],
        },
      },
      {
        // These need a Postgres, and fail without one
        test: {
          name: 'server',
          include: [SERVER],
          globalSetup: 'packages/server/testing/start.ts',
        },
      },
    ],
  },
})
