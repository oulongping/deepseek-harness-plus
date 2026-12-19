import { describe, expect, it } from 'vitest'
import {
  resolveDesktopAutoUpdateConfig,
  resolveDesktopUploadConfig,
  resolveDesktopUpdateFeedOverride,
} from '@deepseek-ai/dsh-desktop-publisher/desktop-enterprise-feed.mjs'

describe('desktop enterprise update feed', () => {
  it('normalizes an explicit account-service feed URL', () => {
    expect(resolveDesktopUpdateFeedOverride({
      DSH_DESKTOP_UPDATE_FEED_URL: ' http://localhost:8080/api/enterprise/updates/feed/win-x64 ',
    })).toBe('http://localhost:8080/api/enterprise/updates/feed/win-x64/')
    expect(resolveDesktopUpdateFeedOverride({})).toBeUndefined()
    expect(resolveDesktopUpdateFeedOverride({ DSH_DESKTOP_UPDATE_FEED_URL: '  ' })).toBeUndefined()
  })

  it('uses an explicit account-service feed without cloud deployment settings', () => {
    expect(resolveDesktopAutoUpdateConfig({
      DSH_DESKTOP_UPDATE_FEED_URL: 'http://localhost:8080/api/enterprise/updates/feed/win-x64',
    }, 'win32', 'x64')).toEqual({
      environment: 'test',
      channel: 'stable',
      target: 'win-x64',
      origin: 'http://localhost:8080',
      publicUrl: 'http://localhost:8080/api/enterprise/updates/feed/win-x64/',
      keyPrefix: 'api/enterprise/updates/feed/win-x64',
      binaryKeyPrefix: 'api/enterprise/updates/feed/win-x64',
    })
    expect(() => resolveDesktopUploadConfig({
      DSH_DESKTOP_UPDATE_FEED_URL: 'http://localhost:8080/api/enterprise/updates/feed/win-x64/',
    }, 'win32', 'x64')).toThrow(/admin console/u)
  })

  it.each([
    'not-a-url',
    'ftp://updates.example.com/feed/',
    'https://user:secret@updates.example.com/feed/',
    'https://updates.example.com/feed/?channel=stable',
    'https://updates.example.com/feed/#fragment',
  ])('rejects invalid account-service feed URL %j', (feed) => {
    expect(() => resolveDesktopAutoUpdateConfig({
      DSH_DESKTOP_UPDATE_FEED_URL: feed,
    }, 'win32', 'x64')).toThrow(/DSH_DESKTOP_UPDATE_FEED_URL/u)
  })

  it('delegates to the upstream COS configuration when no feed is configured', () => {
    expect(resolveDesktopAutoUpdateConfig({
      DSH_DESKTOP_AUTO_UPDATE_ENV: 'production',
      DSH_DESKTOP_UPDATE_CHANNEL: 'stable',
    }, 'darwin', 'arm64')).toMatchObject({
      environment: 'production',
      target: 'mac-arm64',
      origin: 'https://download.deepseek.com',
      publicUrl: 'https://download.deepseek.com/dsh-desk/feeds/mac-arm64/',
    })
  })
})
