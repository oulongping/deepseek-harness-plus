import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ClientRow } from '../src/api.ts'
import { clientDeviceKey, latestClientRows } from '../src/clients.ts'

const ALICE = '00000000-0000-0000-0000-000000000001'
const BOB = '00000000-0000-0000-0000-000000000002'
const T1 = '2026-12-01T10:00:00Z'
const T2 = '2026-12-02T10:00:00Z'
const T3 = '2026-12-03T10:00:00Z'

function row(
  userId: string,
  username: string,
  deviceId: string,
  deviceName: string,
  platform: string,
  lastSeenAt: string | null,
): ClientRow {
  return {
    userId,
    username,
    displayName: username,
    dshInstance: `dsh:instance-${username}`,
    hostUrl: 'http://127.0.0.1:3080',
    department: '研发中心',
    team: '平台组',
    status: 'ACTIVE',
    version: '0.3.0',
    lastSeenAt,
    deviceId,
    deviceName,
    platform,
    arch: 'arm64',
    policyVersion: 'v1',
    policyGroup: 'default',
    policyUpToDate: true,
    online: lastSeenAt !== null,
    compliant: true,
    complianceIssues: [],
    updateStatus: 'CURRENT',
  }
}

test('uses account id as device group key', () => {
  const entry = row(ALICE, 'alice', 'dev-1', 'host-a', 'macOS', T1)
  assert.equal(clientDeviceKey(entry), ALICE)
})

test('keeps latest installation per account across device changes', () => {
  const aliceOldMac = row(ALICE, 'alice', 'dev-1', '192.168.0.105', 'macOS', T1)
  const aliceOldWindows = row(ALICE, 'alice', 'dev-2', 'WIN-1', 'Windows', T2)
  const aliceLatest = row(ALICE, 'alice', 'dev-3', 'macbook.local', 'macOS', T3)
  const bobOld = row(BOB, 'bob', 'dev-4', 'bob-old', 'macOS', T1)
  const bobLatest = row(BOB, 'bob', 'dev-5', 'bob.local', 'macOS', T2)

  const result = latestClientRows([aliceOldMac, bobOld, aliceOldWindows, bobLatest, aliceLatest])

  assert.deepEqual(result, [aliceLatest, bobLatest])
})

test('prefers timed heartbeats and keeps first when all are missing', () => {
  const aliceNoHeartbeat = row(ALICE, 'alice', 'dev-1', 'host-a', 'macOS', null)
  const aliceSeen = row(ALICE, 'alice', 'dev-2', 'host-b', 'macOS', T1)
  const bobMissingFirst = row(BOB, 'bob', 'dev-3', 'host-c', 'macOS', null)
  const bobMissingSecond = row(BOB, 'bob', 'dev-4', 'host-d', 'macOS', null)

  const result = latestClientRows([aliceNoHeartbeat, bobMissingFirst, aliceSeen, bobMissingSecond])

  assert.deepEqual(result, [aliceSeen, bobMissingFirst])
})

test('keeps first row when timestamps tie', () => {
  const first = row(ALICE, 'alice', 'dev-1', 'host-a', 'macOS', T2)
  const second = row(ALICE, 'alice', 'dev-2', 'host-b', 'macOS', T2)

  assert.deepEqual(latestClientRows([first, second]), [first])
})

test('returns empty list for no installations', () => {
  assert.deepEqual(latestClientRows([]), [])
})
