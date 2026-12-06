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

  override async readRecord(_key: CredentialKey): Promise<CredentialRecord | undefined> {
    return undefined
  }

  override async describeRecord(_key: CredentialKey): Promise<CredentialRecordInfo> {
    return { configured: false, writable: true }
  }

  override async listRecords(): Promise<readonly CredentialRecordEntry[]> {
    return []
  }

  override async modifyRecord(
    _key: CredentialKey,
    _mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined> {
    return undefined
  }

  override async deleteRecord(_key: CredentialKey): Promise<void> {}
}
