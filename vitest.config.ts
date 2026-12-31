import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['{apps,packages,scripts}/**/*.test.ts'],
    // The rules have a run of their own, because each of them starts a whole tool
    exclude: [...configDefaults.exclude, 'scripts/rules/**'],
  },
})
