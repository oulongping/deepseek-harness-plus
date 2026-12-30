/** Client-policy compliance evaluation and version ordering. */
import { describe, expect, it } from 'vitest'
import { compareVersions, evaluateClientCompliance } from '../src/compliance.ts'
import type { EnterpriseClientPolicy, EnterpriseUpdate } from '../src/types.ts'

const POLICY: EnterpriseClientPolicy = {
  minVersion: '0.2.3',
  updateChannel: 'stable',
  telemetryEnabled: true,
  allowedPlatforms: ['macOS', 'Windows'],
  allowExternalEndpoints: false,
  diagnosticsUpload: true,
}

const UPDATE: EnterpriseUpdate = {
  channel: 'stable',
  version: '0.2.4',
  rolloutPercent: 100,
  mandatory: true,
  paused: false,
  publishedAt: '2026-12-05',
  deadline: '2026-12-08',
  notes: '',
  releaseNotes: [],
  eligible: true,
  allowDowngrade: false,
  rollbackReason: '',
}

const DEADLINE_PASSED = Date.UTC(2026, 11, 9, 12)

describe('compareVersions', () => {
  it('orders releases numerically and pre-releases before their release', () => {
    expect(compareVersions('0.2.3', '0.2.3')).toBe(0)
    expect(compareVersions('0.2.3', '0.2.4')).toBeLessThan(0)
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0)
    expect(compareVersions('0.2.3-alpha.3', '0.2.3')).toBeLessThan(0)
    expect(compareVersions('0.2.3-rc.1', '0.2.3-beta.2')).toBeGreaterThan(0)
    expect(compareVersions('0.2.3+build.7', '0.2.3')).toBe(0)
  })
})

describe('evaluateClientCompliance', () => {
  it('accepts a client at the minimum version on an allowed platform', () => {
    expect(evaluateClientCompliance(POLICY, {
      deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '0.2.3',
    })).toEqual({
      compliant: true, issues: [], platform: 'macOS', version: '0.2.3', minVersion: '0.2.3',
    })
  })

  it('reports an old or unknown version', () => {
    const old = evaluateClientCompliance(POLICY, {
      deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '0.2.2',
    })
    expect(old.issues).toEqual(['version'])
    const unknown = evaluateClientCompliance(POLICY, {
      deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '',
    })
    expect(unknown.compliant).toBe(false)
    expect(unknown.issues).toEqual(['version'])
  })

  it('matches platforms case-insensitively and reports both unmet requirements', () => {
    expect(evaluateClientCompliance(
      { ...POLICY, allowedPlatforms: ['macOS'] },
      { deviceName: 'studio', platform: 'macos', arch: 'arm64', appVersion: '1.0.0' },
    ).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, {
      deviceName: 'phone', platform: 'iOS', arch: 'arm64', appVersion: '0.2.1',
    }).issues).toEqual(['version', 'platform'])
  })

  it('accepts every platform when the policy names none', () => {
    expect(evaluateClientCompliance(
      { ...POLICY, minVersion: '', allowedPlatforms: [] },
      { deviceName: 'studio', platform: 'FreeBSD', arch: 'x64', appVersion: '' },
    ).compliant).toBe(true)
  })

  it('reports a required update only after its deadline, once rolled out and not paused', () => {
    const old = { deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '0.2.3' }
    expect(evaluateClientCompliance(POLICY, old, UPDATE, DEADLINE_PASSED).issues).toEqual(['update'])
    expect(evaluateClientCompliance(
      POLICY, { ...old, appVersion: '0.2.4' }, UPDATE, DEADLINE_PASSED,
    ).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, old, { ...UPDATE, deadline: '2026-12-09' }, DEADLINE_PASSED).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, old, { ...UPDATE, eligible: false }, DEADLINE_PASSED).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, old, { ...UPDATE, paused: true }, DEADLINE_PASSED).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, old, { ...UPDATE, mandatory: false }, DEADLINE_PASSED).compliant).toBe(true)
  })

  it('requires a newer client to install a mandatory rollback when downgrades are allowed', () => {
    const newer = { deviceName: 'studio', platform: 'macOS', arch: 'arm64', appVersion: '0.2.5' }
    expect(evaluateClientCompliance(POLICY, newer, UPDATE, DEADLINE_PASSED).compliant).toBe(true)
    expect(evaluateClientCompliance(POLICY, newer, { ...UPDATE, allowDowngrade: true }, DEADLINE_PASSED).issues)
      .toEqual(['update'])
  })
})
