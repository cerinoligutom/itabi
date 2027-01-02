// The one repository that apply.ts and compare.ts are for. Left to itself, gh takes the one that GH_REPO, GH_HOST or
// the remotes of the folder name. So its address is always written out, and who meant another one is told so
import '../git/by-folder.ts'
import { spawnSync } from 'node:child_process'

const HOST = 'github.com'
const NAME = 'cerinoligutom/itabi'

/** How every call of gh begins */
export const API = ['api', '--hostname', HOST, '-H', 'X-GitHub-Api-Version: 2026-03-10']

/** HOST/OWNER/REPO, from that or from the address of a remote. Leaves out a name and a password in it */
const read = (text: string, host?: string) => {
  const parts =
    /^(?:(?:[a-z+]+:\/\/)?(?:[^@/]*@)?([^/:@]+)(?::\d+)?[/:])?([^/:@]+\/[^/:@]+?)(?:\.git)?\/?$/i
  const [, named = host, name] = parts.exec(text) ?? []
  return named && name && `${named}/${name}`
}

/** What gh would take, in its own order, and where that comes from. This asks only git */
const meant = (): { from: string; name?: string } => {
  const { GH_HOST, GH_REPO } = process.env
  if (GH_HOST && GH_HOST.toLowerCase() !== HOST) return { from: 'GH_HOST', name: GH_HOST }
  if (GH_REPO) return { from: 'GH_REPO', name: read(GH_REPO, HOST) }
  const { stdout } = spawnSync('git', ['remote', '-v'], { encoding: 'utf8' })
  const remotes = (stdout ?? '').split('\n').flatMap((line) => {
    const [, remote, address] = /^(\S+)\t(.*) \(fetch\)/.exec(line) ?? []
    return remote && address ? [{ remote, address }] : []
  })
  const first =
    ['upstream', 'github', 'origin'].flatMap((name) =>
      remotes.filter(({ remote }) => remote === name),
    )[0] ?? remotes[0]
  if (!first) return { from: 'this folder', name: 'no repository on GitHub' }
  return { from: `the remote “${first.remote}” of this folder`, name: read(first.address) }
}

/** Says which repository it is and gives its path. If another one is meant, it ends the script before gh is asked */
export const repository = () => {
  const { from, name } = meant()
  if (name?.toLowerCase() !== `${HOST}/${NAME}`) {
    console.error(
      `Nothing was read or changed. This is only for ${HOST}/${NAME}, but ${from} names ${name ?? 'something else'}`,
    )
    process.exit(1)
  }
  console.log(`For ${HOST}/${NAME}`)
  return `repos/${NAME}`
}
