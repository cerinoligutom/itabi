import sodium from 'libsodium-wrappers-sumo'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import * as all from './fingerprint.ts'

const id = 'ab'.repeat(16)
const label: all.Label = { id, book: id, device: id, series: id, number: 1, key: id }
const only = new Error('encryption failed')

describe('what the server may use of the encryption', () => {
  afterEach(() => void vi.restoreAllMocks())

  // The server gets at all of it. So whatever else is handed out from there, and the library above all, is refused here
  it('is this and nothing else', async () => {
    expectTypeOf({ ...all }).toEqualTypeOf<{
      START: string
      attempt: <T>(run: () => T) => T
      fields: (l: all.Label) => string
      fingerprint: (before: string, l: all.Label) => string
      hex: (value: string, length?: number) => string
      id: (v: string) => string
      number: (n: number, min?: number) => number
      ready: () => Promise<void>
      requireValid: (ok: boolean) => void
    }>()
    // What the types do not show: something hung on a function, or an answer that they call none
    expect(Object.values(all).flatMap((one) => Object.keys(Object(one)))).toEqual(
      Object.keys(all.START),
    )
    expect(await all.ready()).toBeUndefined()
  })

  it('says only “encryption failed”, whatever went wrong', async () => {
    await all.ready()
    const bad = {
      ...label,
      get book(): string {
        throw new Error('sentinel')
      },
    }
    expect(() => all.fingerprint(all.START, bad)).toThrow(only)
    expect(() => all.fields(bad)).toThrow(only)
    expect(() => all.fingerprint('short', label)).toThrow(only)
    vi.spyOn(sodium, 'crypto_generichash').mockImplementation(() => {
      throw new Error('sentinel')
    })
    expect(() => all.fingerprint(all.START, label)).toThrow(only)
    vi.spyOn(sodium, 'ready', 'get').mockReturnValue(Promise.reject(new Error('sentinel')))
    await expect(all.ready()).rejects.toThrow(only)
  })
})
