/**
 * Offline cache of the latest deployment policy snapshot. The snapshot contains no
 * secrets; it is keyed by the signed-in subject so a cached policy is never served to
 * a different account.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/policy-cache
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { EnterprisePolicySnapshot } from './types.ts'

/** Persists one policy snapshot per Host state directory. */
export interface PolicyCache {
  /**
   * Load the cached snapshot for one subject.
   * @param subject - signed-in subject identifier.
   * @returns the cached snapshot when it belongs to the subject.
   */
  load(subject: string): Promise<EnterprisePolicySnapshot | undefined>
  /**
   * Save one snapshot, replacing the previous cache.
   * @param snapshot - latest successful policy snapshot.
   */
  save(snapshot: EnterprisePolicySnapshot): Promise<void>
  /** Remove the cached snapshot. */
  clear(): Promise<void>
}

/** @returns the default cache path under `$DSH_HOME` or `~/.dsh`. */
export function defaultPolicyCachePath(): string {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  return join(home, 'enterprise-policy-cache.json')
}

/**
 * Create a file-backed policy cache.
 * @param path - cache file path; defaults to {@link defaultPolicyCachePath}.
 * @returns the cache store.
 */
export function createPolicyCache(path: string = defaultPolicyCachePath()): PolicyCache {
  return {
    async load(subject) {
      try {
        const text = await readFile(path, 'utf8')
        const parsed: unknown = JSON.parse(text)
        if (typeof parsed !== 'object' || parsed === null) return undefined
        const record = parsed as Record<string, unknown>
        if (record.version !== 1 || record.subject !== subject) return undefined
        const snapshot = record.snapshot
        if (typeof snapshot !== 'object' || snapshot === null) return undefined
        return snapshot as EnterprisePolicySnapshot
      } catch {
        // Missing or malformed caches fall back to a live policy read.
        return undefined
      }
    },
    async save(snapshot) {
      const payload = JSON.stringify({ version: 1, subject: snapshot.identity.subject, snapshot })
      await mkdir(dirname(path), { recursive: true })
      const temporary = `${path}.${process.pid}.tmp`
      await writeFile(temporary, payload, { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, path)
    },
    async clear() {
      try {
        await writeFile(path, JSON.stringify({ version: 1, subject: '', snapshot: null }), {
          encoding: 'utf8',
          mode: 0o600,
        })
      } catch {
        // Clearing a cache that cannot be written is best-effort.
      }
    },
  }
}
