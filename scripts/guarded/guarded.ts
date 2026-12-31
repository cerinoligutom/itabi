// Which changed files belong to a guarded folder, by the list in .github/guarded.txt
export const read = (list: string) =>
  list
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))

const covers = (path: string, file: string) =>
  path.startsWith('**/')
    ? file === path.slice(3) || file.endsWith(path.slice(2))
    : file === path || file.startsWith(`${path}/`)

export const guarded = (paths: readonly string[], files: readonly string[]) =>
  files.filter((file) => paths.some((path) => covers(path, file)))
