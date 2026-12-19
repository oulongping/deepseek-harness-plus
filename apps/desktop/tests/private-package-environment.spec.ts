import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadDesktopPackageEnvironment, validateDesktopPackageEnvironment } from '../scripts/desktop-package-environment.mjs'

const WINDOWS = { platform: 'win32', arch: 'x64' } as const
const POLICY = { DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://policy.example.com',
  DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://login.example.com'] }) }

async function withDirectory(action: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'desktop-env-private-'))
  try {
    await action(directory)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

describe('Private Desktop packaging environment', () => {
  it('loads an account-service update feed from the Windows file for unsigned builds', async () => {
    await withDirectory(async (directory) => {
      await writeFile(join(directory, '.env.windows'), [
        'DSH_DESKTOP_APP_ID=com.example.desktop',
        `DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN=${POLICY.DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN}`,
        `DSH_DESKTOP_MANDATORY_UPDATE_CONFIG=${POLICY.DSH_DESKTOP_MANDATORY_UPDATE_CONFIG}`,
        'DSH_DESKTOP_UPDATE_FEED_URL=http://localhost:8080/api/enterprise/updates/feed/win-x64/',
        'DSH_DESKTOP_UPDATE_CHANNEL=stable',
      ].join('\n'))
      const selected = loadDesktopPackageEnvironment('win32', {}, directory, { unsigned: true })
      expect(selected.DSH_DESKTOP_UPDATE_FEED_URL).toBe('http://localhost:8080/api/enterprise/updates/feed/win-x64/')
      expect(selected.DSH_DESKTOP_UPDATE_CHANNEL).toBe('stable')
      expect(() => { validateDesktopPackageEnvironment(selected, WINDOWS, { unsigned: true }) }).not.toThrow()
    })
  })
})
