/** Minimal writable credential provider for the enterprise-auth host fixture. */
import {
  CredentialProvider,
  type CredentialInfo,
  type CredentialKey,
  type CredentialRecord,
  type CredentialRecordEntry,
  type CredentialRecordInfo,
  type CredentialRef,
  type ResolvedCredential,
} from '@deepseek-ai/dsh-credentials'

/** In-memory credential provider whose writes can be made to fail. */
export class TestCredentials extends CredentialProvider {
  readonly values = new Map<string, string>()
  readonly records = new Map<string, CredentialRecord>()
  failSet = false
  failUnset = false

  override async resolve(ref: CredentialRef): Promise<ResolvedCredential | undefined> {
    const value = this.values.get(ref)
    return value === undefined ? undefined : { value, source: 'test' }
  }

  override async describe(ref: CredentialRef): Promise<CredentialInfo> {
    return { configured: this.values.has(ref), writable: true }
  }

  override async set(ref: CredentialRef, value: string): Promise<void> {
    if (this.failSet) throw new Error('test credential write failed')
    this.values.set(ref, value)
  }

  override async unset(ref: CredentialRef): Promise<void> {
    if (this.failUnset) throw new Error('test credential removal failed')
    this.values.delete(ref)
  }

  override async readRecord(key: CredentialKey): Promise<CredentialRecord | undefined> {
    return this.records.get(key)
  }

  override async describeRecord(key: CredentialKey): Promise<CredentialRecordInfo> {
    const record = this.records.get(key)
    return record === undefined
      ? { configured: false, writable: true }
      : { configured: true, kind: record.kind, writable: true }
  }

  override async listRecords(): Promise<readonly CredentialRecordEntry[]> {
    return [...this.records.entries()].map(([key, record]) => ({ key: key as CredentialKey, kind: record.kind }))
  }

  override async modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined> {
    const next = await mutate(this.records.get(key))
    if (next === undefined) return undefined
    this.records.set(key, next)
    return next
  }

  override async deleteRecord(key: CredentialKey): Promise<void> {
    this.records.delete(key)
  }
}
