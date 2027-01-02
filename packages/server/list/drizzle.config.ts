import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: 'packages/server/list/tables.ts',
  out: 'packages/server/list/migrations',
})
