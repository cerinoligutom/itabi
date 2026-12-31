// Everyone whose work comes in has accepted AGREEMENT.md, by adding a line to CONTRIBUTORS.md
const BOTS = ['renovate[bot]', 'github-actions[bot]']
const LINE = /^- @([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}), version (\d+), \d{4}-\d{2}-\d{2}$/i

export const accepted = (list: string, author: string, version: number) =>
  BOTS.includes(author) ||
  list.split('\n').some((line) => {
    const [, handle, agreed] = LINE.exec(line.trim()) ?? []
    return handle?.toLowerCase() === author.toLowerCase() && Number(agreed) === version
  })

export const versionOf = (agreement: string) => {
  const version = Number(/^# .*, version (\d+)/m.exec(agreement)?.[1])
  if (!Number.isInteger(version)) throw new Error('AGREEMENT.md does not say which version it is')
  return version
}
