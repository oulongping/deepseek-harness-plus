import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  desktopBuildDateSegment,
  suggestDesktopBuildVersion,
} from '../scripts/desktop-build-version-discovery.ts'

const PRERELEASE = '0.1.6-alpha.2'
const STABLE = '0.1.6'
const DATE = '20260921'
const directories: string[] = []
const servers: Server[] = []

async function artifactsWith(names: readonly string[]): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-discovery-'))
  directories.push(directory)
  for (const name of names) await writeFile(join(directory, name), '')
  return directory
}

async function feedServing(status: number, body: unknown): Promise<string> {
  const server = createServer((_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  servers.push(server)
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', () => resolveListen())
  })
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${String(port)}/api/enterprise/updates/feed/win-x64/`
}

afterEach(async () => {
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true })
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolveClose) => {
    server.close(() => resolveClose())
  })))
})

describe('desktop build version discovery', () => {
  it('formats the date segment in the build host time zone', () => {
    expect(desktopBuildDateSegment(new Date(2026, 8, 21))).toBe('20260921')
    expect(desktopBuildDateSegment(new Date(2026, 0, 5))).toBe('20260105')
  })

  it('starts at one when nothing is taken', async () => {
    const artifactsRoot = await artifactsWith([])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'win-x64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.1`)
  })

  it('numbers a stable product version under the documented test prerelease', async () => {
    const artifactsRoot = await artifactsWith([`deepseek-harness-plus-${STABLE}-test.${DATE}.4-win-x64.exe`])
    await expect(suggestDesktopBuildVersion({ productVersion: STABLE, target: 'win-x64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${STABLE}-test.${DATE}.5`)
  })

  it('numbers after the highest local artifact for the same date', async () => {
    const artifactsRoot = await artifactsWith([
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.1-win-x64.exe`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.2-win-x64.exe`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.10-win-x64.exe`,
    ])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'win-x64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.11`)
  })

  it('ignores artifacts from another date or product version', async () => {
    const artifactsRoot = await artifactsWith([
      `deepseek-harness-plus-${PRERELEASE}.20260920.7-win-x64.exe`,
      `deepseek-harness-plus-0.1.5-alpha.1.${DATE}.9-win-x64.exe`,
      `deepseek-harness-plus-${PRERELEASE}-win-x64.exe`,
      'unrelated.exe',
    ])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'win-x64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.1`)
  })

  it('reads macOS artifact names too', async () => {
    const artifactsRoot = await artifactsWith([
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.3-mac-arm64.dmg`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.3-mac-arm64.zip`,
    ])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'mac-arm64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.4`)
  })

  it('numbers after existing unnotarized DMG and ZIP artifacts', async () => {
    const artifactsRoot = await artifactsWith([
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.2-mac-arm64-unnotarized.dmg`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.4-mac-arm64-unnotarized.zip`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.9-mac-arm64-unnotarized.zip.blockmap`,
    ])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'mac-arm64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.5`)
  })

  it('counts unsigned Windows artifacts written under their own suffix', async () => {
    const artifactsRoot = await artifactsWith([
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.2-win-x64-unsigned.exe`,
      `deepseek-harness-plus-${PRERELEASE}.${DATE}.5-win-x64-unsigned.exe.blockmap`,
    ])
    await expect(suggestDesktopBuildVersion({ productVersion: PRERELEASE, target: 'win-x64', environment: {}, date: DATE, artifactsRoot }))
      .resolves.toBe(`${PRERELEASE}.${DATE}.3`)
  })

  it('numbers from local artifacts when only the mandatory-update test deployment is configured', async () => {
    const artifactsRoot = await artifactsWith([`deepseek-harness-plus-${PRERELEASE}.${DATE}.2-win-x64-unsigned.exe`])
    await expect(suggestDesktopBuildVersion({
      productVersion: PRERELEASE, target: 'win-x64', date: DATE, artifactsRoot,
      environment: {
        DSH_DESKTOP_AUTO_UPDATE_ENV: 'test',
        DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://auth.example.com',
      },
    })).resolves.toBe(`${PRERELEASE}.${DATE}.3`)
  })

  it('rejects an incomplete upload destination instead of numbering locally', async () => {
    const artifactsRoot = await artifactsWith([])
    await expect(suggestDesktopBuildVersion({
      productVersion: PRERELEASE, target: 'win-x64', date: DATE, artifactsRoot,
      environment: { DOWNLOAD_TEST_COS_BUCKET: 'example-bucket' },
    })).rejects.toThrow(/DOWNLOAD_TEST_ORIGIN/u)
  })

  it('numbers after installers the account-service feed already lists for the target and channel', async () => {
    const feed = await feedServing(200, [
      { channel: 'stable', version: `${PRERELEASE}.${DATE}.1`, target: 'win-x64' },
      { channel: 'stable', version: `${PRERELEASE}.${DATE}.4`, target: 'win-x64' },
      { channel: 'stable', version: `${PRERELEASE}.${DATE}.9`, target: 'mac-arm64' },
      { channel: 'develop', version: `${PRERELEASE}.${DATE}.7`, target: 'win-x64' },
      { channel: 'stable', version: 'not-a-version', target: 'win-x64' },
    ])
    const artifactsRoot = await artifactsWith([])
    await expect(suggestDesktopBuildVersion({
      productVersion: PRERELEASE, target: 'win-x64', date: DATE, artifactsRoot,
      environment: { DSH_DESKTOP_UPDATE_FEED_URL: feed },
    })).resolves.toBe(`${PRERELEASE}.${DATE}.5`)
  })

  it('numbers from local artifacts when the account-service feed fails', async () => {
    const feed = await feedServing(503, { error: 'unavailable' })
    const artifactsRoot = await artifactsWith([`deepseek-harness-plus-${PRERELEASE}.${DATE}.2-win-x64-unsigned.exe`])
    await expect(suggestDesktopBuildVersion({
      productVersion: PRERELEASE, target: 'win-x64', date: DATE, artifactsRoot,
      environment: { DSH_DESKTOP_UPDATE_FEED_URL: feed },
    })).resolves.toBe(`${PRERELEASE}.${DATE}.3`)
  })
})
