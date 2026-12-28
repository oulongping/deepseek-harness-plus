import { reactive } from 'vue'
import { fetchMe, type Me } from './api'
import { tokenRevision } from './oidc'

const ME_TTL_MS = 30_000

let mePromise: Promise<Me> | null = null
let meLoadedAt = 0
let meRevision = -1

/** Reactive view of the signed-in administrator used by the shell and route guards. */
export const session = reactive<{ me: Me | null }>({ me: null })

/** Drops the cached administrator so the next navigation re-reads roles and permissions. */
export function clearMeCache(): void {
  mePromise = null
  meLoadedAt = 0
  meRevision = -1
  session.me = null
}

/**
 * Loads the signed-in administrator, reusing a short-lived cache tied to the current token set.
 *
 * @param force whether to bypass the cached value
 * @returns administrator summary
 */
export async function loadMe(force = false): Promise<Me> {
  const revision = tokenRevision.value
  if (
    !force &&
    session.me !== null &&
    meRevision === revision &&
    Date.now() - meLoadedAt < ME_TTL_MS
  ) {
    return session.me
  }
  if (!force && mePromise !== null) {
    return mePromise
  }
  mePromise = fetchMe()
    .then((me) => {
      session.me = me
      meLoadedAt = Date.now()
      meRevision = revision
      return me
    })
    .catch((failure: unknown) => {
      mePromise = null
      throw failure
    })
  return mePromise
}

/**
 * Tests whether the signed-in administrator holds a permission. A write permission also satisfies
 * the matching read permission.
 *
 * @param permission permission id such as {@code org.read}
 * @returns whether the permission is granted
 */
export function hasPermission(permission: string): boolean {
  const me = session.me
  if (me === null) return false
  if (me.roles.includes('ADMIN')) return true
  if (me.permissions.includes(permission)) return true
  if (permission.endsWith('.read')) {
    const write = `${permission.slice(0, -'.read'.length)}.write`
    return me.permissions.includes(write)
  }
  return false
}

/**
 * Tests whether any listed permission is granted.
 *
 * @param permissions candidate permission ids
 * @returns whether at least one permission is granted
 */
export function hasAnyPermission(permissions: string[]): boolean {
  return permissions.some(hasPermission)
}

/**
 * Reports whether the account may enter the administration console.
 *
 * @param me administrator summary
 * @returns whether the account has any administration capability
 */
export function hasAdminAccess(me: Me): boolean {
  return me.roles.includes('ADMIN') || me.permissions.length > 0
}
