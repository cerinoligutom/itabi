import { canonical } from '../json.ts'

/** For tests. A moment in January 2027, by which the made-up entries are counted */
export const START = 1_799_582_400_000

/**
 * For tests. An ID that can be told from others at a glance, such as `snack` or `spend 3`, in hex. It has room for 16
 * plain characters. A longer name is refused, because two that begin alike would get one ID.
 */
export const madeUpId = (name: string): string => {
  const signs = Array.from(name, (sign) => sign.charCodeAt(0).toString(16).padStart(2, '0'))
  const id = signs.join('').padEnd(32, '0')
  if (id.length > 32) throw new RangeError(`too long for a made-up ID: ${name}`)
  return id
}

/** For tests. The text of an entry by a made-up device. The higher its `at`, the later it is */
export const madeUpText = (kind: string, body: unknown, at: number, more: object = {}): string => {
  const place = { at: START + at, clock: START + at, number: 1, offset: 480, tick: 0 }
  const written = { ...place, zone: 'Asia/Manila' }
  return canonical({ body, by: madeUpId('phone'), form: 1, kind, written, ...more })
}
