// The one repository that apply.ts and compare.ts are for. Left to itself, gh takes the one that GH_REPO, GH_HOST or
// the remotes of the folder name. So its address is always written out, and who meant another one is told so
import '../git/by-folder.ts'
import { spawnSync } from 'node:child_process'

const HOST = 'github.com'
const NAME = 'cerinoligutom/itabi'

/** How every call of gh begins */
export const API = ['api', '--hostname', HOST, '-H', 'X-GitHub-Api-Version: 2026-03-10']

// What may stand before OWNER/REPO. Nothing else passes, because “github.com/a/b” as a remote is a folder, and an
// address can hold a password. Too strict is fine: with GH_REPO a person can always say which one they mean
const REMOTE = [`git@${HOST}:`, `ssh://git@${HOST}/`, `https://${HOST}/`]
const SHORT = ['', `${HOST}/`, ...REMOTE]

const read = (text: string, beginnings: string[]) =>
  beginnings
    .filter((beginning) => text.startsWith(beginning))
    .map((beginning) => text.slice(beginning.length))
    .find((rest) => /^[a-z\d-]+\/[\w.-]+$/i.test(rest))
    ?.replace(/\.git$/, '')

export const fromRemote = (address: string) => read(address, REMOTE)
export const fromVariable = (text: string) => read(text, SHORT)

const git = (...args: string[]) => {
  const { status, stdout } = spawnSync('git', args, { encoding: 'utf8' })
  return status === 0 ? stdout : ''
}

/** What speaks against this repository, or nothing. It takes the remote that gh would, and asks only git. It never
 * repeats a text that has not passed as a host or as OWNER/REPO, because that may be a password */
const objection = () => {
  const { GH_HOST, GH_REPO } = process.env
  if (GH_HOST && GH_HOST.toLowerCase() !== HOST) {
    const plain = /^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(GH_HOST)
    return `GH_HOST names ${plain ? GH_HOST : 'something else'}`
  }
  const judge = (from: string, name: string | undefined, otherwise: string) => {
    if (!name) return `${from} ${otherwise}`
    return name.toLowerCase() === NAME ? undefined : `${from} names ${HOST}/${name}`
  }
  if (GH_REPO) return judge('GH_REPO', fromVariable(GH_REPO), 'is not OWNER/REPO')

  const remotes = git('remote').split('\n').filter(Boolean)
  const named = ['upstream', 'github', 'origin']
    .map((name) => remotes.filter((remote) => remote.toLowerCase() === name))
    .find((found) => found.length)
  const [remote, ...more] = named ?? remotes
  if (!remote) return 'git names no remote for this folder'
  if (more.length) return 'this folder has several remotes, and none comes first'
  // Of one remote only, so a second line is a second address or an odd one, and neither passes
  const address = git('remote', 'get-url', '--all', '--', remote).replace(/\n$/, '')
  return judge(
    named ? `the remote “${remote.toLowerCase()}” of this folder` : 'the remote of this folder',
    fromRemote(address),
    `has no address that passes here. If you do mean ${NAME}, put GH_REPO=${NAME} before the command`,
  )
}

/** Says which repository it is and gives its path. If another one is meant, it ends the script before gh is asked */
export const repository = () => {
  const against = objection()
  if (against) {
    console.error(`Nothing was read or changed. This is only for ${HOST}/${NAME}, but ${against}`)
    process.exit(1)
  }
  console.log(`For ${HOST}/${NAME}`)
  return `repos/${NAME}`
}
