import type { ClientRow } from './api'

/**
 * One deployment account maps to one managed client instance (one DSH Host and instance
 * binding). Historical installation rows from reinstalls or version upgrades keep different
 * device ids, hostnames, and platforms, but belong to the same account group.
 * Mirrors `clientDeviceKey` in `EnterpriseService.java`; update both and keep the paired tests
 * (`admin-web/tests/clients.test.ts` and `EnterpriseClientRowsTest.java`) aligned.
 */
export function clientDeviceKey(row: ClientRow): string {
  return row.userId
}

/**
 * Keeps the most recently seen installation for each device group, in first-seen account order.
 * Mirrors `latestClientRows` in `EnterpriseService.java`; update both and keep the paired tests
 * aligned.
 */
export function latestClientRows(rows: readonly ClientRow[]): ClientRow[] {
  const byDevice = new Map<string, ClientRow>()
  for (const row of rows) {
    const key = clientDeviceKey(row)
    const current = byDevice.get(key)
    const seen = row.lastSeenAt === null ? Number.NEGATIVE_INFINITY : Date.parse(row.lastSeenAt)
    const currentSeen =
      current?.lastSeenAt == null ? Number.NEGATIVE_INFINITY : Date.parse(current.lastSeenAt)
    if (current === undefined || seen > currentSeen) byDevice.set(key, row)
  }
  return [...byDevice.values()]
}
