// The label of an entry and the fingerprint of a list. Nothing in here locks or unlocks, so the server may use it
import s from 'libsodium-wrappers-sumo'

export type Label = {
  id: string
  book: string
  device: string
  series: string
  number: number
  key: string
}

export function requireValid(ok: boolean) {
  if (!ok) throw Error('encryption failed')
}
export function hex(value: string, length = 64) {
  requireValid(typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value))
  return value
}
export const id = (v: string) => hex(v, 32)
export function number(n: number, min = 1) {
  requireValid(Number.isSafeInteger(n) && n >= min && !Object.is(n, -0))
  return n
}
export const fields = (l: Label) =>
  [id(l.book), id(l.id), id(l.device), id(l.series), number(l.number)].join(' ')

/** Before the first entry of a list */
export const START = '0'.repeat(64)
/** Only once the library is ready */
export const fingerprint = (before: string, l: Label) =>
  s.crypto_generichash(32, `itabi list 1 ${hex(before)} ${fields(l)}`, null, 'hex')
export const ready = () => s.ready
