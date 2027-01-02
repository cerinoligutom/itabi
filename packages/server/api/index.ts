/**
 * The way to the lists from outside. A standard Request goes in and a Response comes out, so anything can run it.
 *
 * GET  /api/books/<book>/entries?after=<place>   {"entries":[…]}, at most 50. A full page means that there may be more
 * POST /api/books/<book>/entries                 a list of 1 to 50 entries gives {"places":[…]}. Safe to send again
 * GET  /api/books/<book>/print?place=<place>     {"print":"…"}, or null if the list does not go that far
 *
 * `nonce` and `locked` travel as base64. Anything that goes wrong is {"code":"…"}
 */
import { z } from 'zod'

import { Refused, type openList, type Reason } from '../list/index.ts'
import { log, type Step } from '../log.ts'
import { fromJson, receive, toJson } from './body.ts'

const ids = z.array(z.string().regex(/^[a-f0-9]{32}$/))
/** The books that somebody may read, and those that they may add to. Somebody without a book has two empty lists */
const asker = z.strictObject({ reads: ids, adds: ids })
export type Asker = z.infer<typeof asker>
/**
 * Says who is asking, by the headers and the method alone. Undefined if nobody is signed in.
 * It is not told which book they ask for, so neither its answer nor the time it takes can give away whether that one exists
 */
export type Who = (asks: { method: string; headers: Headers }) => Promise<Asker | undefined>

/**
 * `who`: sign in first. `unknown`: nothing there, or nothing that you may see. `role`: you may read this book, and not add to it.
 * `cut`: the request ended too early. `failed`: the server's fault, so try again later. The others are those of the list
 */
type Code = Reason | 'who' | 'unknown' | 'role' | 'cut' | 'failed'
const STATUS: Record<Code, number> = {
  batch: 400,
  label: 400,
  place: 400,
  cut: 400,
  who: 401,
  role: 403,
  unknown: 404,
  differs: 409,
  large: 413,
  failed: 500,
}

// A page that somebody kept on the way could be given to others, or hide what was added since
const headers = { 'cache-control': 'no-store' }
const give = (answer: object) => Response.json(answer, { headers })
const refuse = (code: Code) => Response.json({ code }, { status: STATUS[code], headers })

/** Only a whole number, written as one. Anything else is NaN, which the list refuses */
const placeIn = (url: URL, name: string) => {
  const text = url.searchParams.getAll(name).join()
  return String(Number(text)) === text ? Number(text) : NaN
}

export const openApi = (who: Who) => {
  if (typeof who !== 'function') throw new Error('The API needs the part that says who is asking')
  return (list: Awaited<ReturnType<typeof openList>>) =>
    async (request: Request): Promise<Response> => {
      let step: Step | 'body' = 'who'
      try {
        // First of all, and before anything of the body is read. An answer that is not in order throws, like one that fails
        const said = await who({ method: request.method, headers: request.headers })
        if (said === undefined) return refuse('who')
        const { reads, adds } = asker.parse(said)

        const url = new URL(request.url)
        const [, book = '', part] =
          /^\/api\/books\/([a-f0-9]{32})\/(entries|print)$/.exec(url.pathname) ?? []
        // The database is not asked, so a book that is not there and one that is somebody else's are the same
        if (!reads.includes(book)) return refuse('unknown')

        switch (`${request.method} ${part}`) {
          case 'GET entries': {
            step = 'read'
            const page = await list.after(book, placeIn(url, 'after'))
            return give({ entries: page.map(toJson) })
          }
          case 'GET print': {
            step = 'print'
            return give({ print: (await list.print(book, placeIn(url, 'place'))) ?? null })
          }
          case 'POST entries': {
            if (!adds.includes(book)) return refuse('role')
            step = 'body'
            const text = await receive(request.body)
            step = 'add'
            return give({ places: await list.add(book, fromJson(text)) })
          }
          default:
            return refuse('unknown')
        }
      } catch (error) {
        if (error instanceof Refused) return refuse(error.reason)
        // Somebody's connection broke, which is nothing to write down
        if (step === 'body') return refuse('cut')
        log(step, error)
        return refuse('failed')
      }
    }
}
