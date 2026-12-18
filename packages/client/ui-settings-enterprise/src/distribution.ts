/**
 * Verification of private deployment artifacts signed with the server's Ed25519
 * distribution key. Package hashes and signatures are checked before a required
 * enterprise plugin is installed.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/distribution
 */
import { createHash, createPublicKey, verify } from 'node:crypto'

/**
 * Compute the SHA-256 hex digest of downloaded package bytes.
 * @param content - downloaded package bytes.
 * @returns lower-case SHA-256 hex digest.
 */
export function sha256Hex(content: Uint8Array): string {
  return createHash('sha256').update(content).digest('hex')
}

/**
 * Verify one plugin artifact against its SHA-256 digest and Ed25519 signature.
 * @param content - downloaded package bytes.
 * @param expectedSha256 - digest published in the client policy.
 * @param signatureBase64 - Base64 Ed25519 signature over the exact package bytes.
 * @param publicKeyBase64 - Base64 X.509 SPKI Ed25519 public key pinned for the deployment.
 * @throws {Error} when the digest, signature, or public key is invalid.
 */
export function verifyDistributionArtifact(
  content: Uint8Array,
  expectedSha256: string,
  signatureBase64: string,
  publicKeyBase64: string,
): void {
  const actualSha256 = sha256Hex(content)
  if (expectedSha256 === '' || actualSha256 !== expectedSha256.toLowerCase()) {
    throw new Error('enterprise plugin artifact SHA-256 does not match the policy digest')
  }
  let publicKey
  try {
    publicKey = createPublicKey({
      key: Buffer.from(publicKeyBase64, 'base64'),
      format: 'der',
      type: 'spki',
    })
  } catch {
    throw new Error('enterprise distribution public key is invalid')
  }
  let valid = false
  try {
    valid = verify(null, content, publicKey, Buffer.from(signatureBase64, 'base64'))
  } catch {
    valid = false
  }
  if (!valid) {
    throw new Error('enterprise plugin artifact signature is invalid')
  }
}
