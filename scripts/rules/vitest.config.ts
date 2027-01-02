import { defineConfig } from 'vitest/config'

// Before any test starts, and for all that the tests start themselves
import '../git/by-folder.ts'

export default defineConfig({
  test: { include: ['scripts/rules/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 },
})
