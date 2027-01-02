// The server as a process of its own, over real HTTP, for the tests only. They see all that it writes, and can stop it at any moment
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'

import { openServer, type Asker } from '../index.ts'

/** Takes the place of signing in: whoever asks says by themselves what they may see, as JSON, or how this should fail */
const who = async ({ headers }: { headers: Headers }) => {
  const says = headers.get('authorization')
  if (says === null) return undefined
  if (says.startsWith('throw ')) throw Object.assign(new Error(says), { code: says.slice(6) })
  return JSON.parse(says) as Asker
}

const server = await openServer(process.env, who)
const http = createServer(async (incoming, outgoing) => {
  const { method, url, headers } = incoming
  const body = method === 'GET' ? null : (Readable.toWeb(incoming) as ReadableStream<Uint8Array>)
  const given = Object.entries(headers).map(([name, value]): [string, string] => [
    name,
    String(value),
  ])
  const request = new Request(`http://localhost${url}`, {
    method: method!,
    headers: given,
    body,
    duplex: 'half',
  })
  const answer = await server.answer(request)
  // What is still on its way after an early answer is not read any more
  if (!incoming.complete) outgoing.setHeader('connection', 'close')
  outgoing.writeHead(answer.status, Object.fromEntries(answer.headers))
  outgoing.end(Buffer.from(await answer.arrayBuffer()))
})
http.listen(0, '127.0.0.1', () => process.send!(http.address()))
// The test is gone, however it ended
process.on('disconnect', () => process.exit())
