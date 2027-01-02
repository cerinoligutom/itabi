// Import this, and git goes by the folder it runs in. Before that it goes by variables such as GIT_DIR, which
// “git rebase -x” and git hooks set, and then a command meant for a temporary folder changes the real repository.
// All of them go: “git rev-parse --local-env-vars” leaves out some that lead astray too, such as GIT_TEMPLATE_DIR
import { join } from 'node:path'

for (const name of Object.keys(process.env)) if (name.startsWith('GIT_')) delete process.env[name]

// Vitest sets VITEST, also for all that a test starts. There nobody's own settings count, such as a template folder
// with hooks or signing, so that the tests give the same on every computer. Elsewhere they do, as people expect
if (process.env.VITEST) {
  process.env.GIT_CONFIG_GLOBAL = join(import.meta.dirname, 'tests.gitconfig')
  process.env.GIT_CONFIG_NOSYSTEM = '1'
}
