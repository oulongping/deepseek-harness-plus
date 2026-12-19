import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { desktopTargetBuildPaths, unpackedDesktopPaths } from '../scripts/desktop-build-paths.mjs'

describe('Private Desktop build paths', () => {
  it('locates the assembled macOS application by its packaged product name', () => {
    const paths = desktopTargetBuildPaths('mac-arm64')
    const unpacked = join(paths.unsignedArtifacts, 'mac-arm64', 'DeepSeek Harness Plus.app', 'Contents')
    expect(unpackedDesktopPaths(paths.unsignedArtifacts, 'mac-arm64')).toEqual({
      executable: join(unpacked, 'MacOS', 'DeepSeek Harness Plus'), resources: join(unpacked, 'Resources'),
    })
  })
})
