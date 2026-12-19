import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyDesktopUpdateFeed } from '../src/updates/electron-updater/provider.ts'

describe('signed desktop update feed', () => {
  it('accepts a valid Ed25519 signature and rejects missing or tampered feeds', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const encoded = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
    const unsigned = 'version: 0.2.3-rc.2\nfiles:\n  - url: app.zip\n    sha512: ZmFrZQ==\n    size: 4\n'
    const signature = sign(null, Buffer.from(unsigned, 'utf8'), privateKey).toString('base64')
    const signed = `${unsigned}dshSignature: "${signature}"\n`
    expect(() => { verifyDesktopUpdateFeed(signed, encoded) }).not.toThrow()
    expect(() => { verifyDesktopUpdateFeed(unsigned, encoded) }).toThrow(/missing dshSignature/u)
    expect(() => { verifyDesktopUpdateFeed(signed.replace('0.2.3-rc.2', '0.2.3-rc.3'), encoded) })
      .toThrow(/signature is invalid/u)
    const other = generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
    expect(() => { verifyDesktopUpdateFeed(signed, other) }).toThrow(/signature is invalid/u)
  })
})
