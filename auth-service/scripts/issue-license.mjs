#!/usr/bin/env node
import { generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

// Issues an Ed25519-signed private-deployment license JSON file.
// Usage: node scripts/issue-license.mjs --subject "Company" --expires 2027-12-31 --seats 500 --key license-key.json --out license.json

const args = new Map()
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index], process.argv[index + 1])
}
const subject = args.get('--subject')
const expiresAt = args.get('--expires')
const seats = Number(args.get('--seats') ?? '0')
const keyFile = args.get('--key')
const outFile = args.get('--out')
if (!subject || !expiresAt || !keyFile || !outFile || !Number.isInteger(seats) || seats < 0) {
  console.error('usage: node scripts/issue-license.mjs --subject <name> --expires YYYY-MM-DD --seats <n> --key <key-file> --out <license-file>')
  process.exit(2)
}
if (!existsSync(keyFile)) {
  const pair = generateKeyPairSync('ed25519')
  writeFileSync(keyFile, JSON.stringify({
    publicKey: pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    privateKey: pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  }, null, 2) + '\n', { mode: 0o600 })
  console.log(`generated signing key: ${keyFile}`)
}
const keys = JSON.parse(readFileSync(keyFile, 'utf8'))
const payload = `${subject}\n${expiresAt}\n${seats}`
const signature = sign(null, Buffer.from(payload, 'utf8'), {
  key: Buffer.from(keys.privateKey, 'base64'),
  format: 'der',
  type: 'pkcs8',
}).toString('base64')
writeFileSync(outFile, JSON.stringify({ subject, expiresAt, seats, signature }, null, 2) + '\n', { mode: 0o644 })
console.log(`wrote ${outFile}; set AUTH_LICENSE_PUBLIC_KEY=${keys.publicKey}`)
