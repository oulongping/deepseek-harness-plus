/**
 * Git merge driver for `packages/client/ui-brand-official/package.json`.
 *
 * This distribution's only edit to that upstream file is the branded
 * `description`, which sits next to the `version` upstream bumps on every
 * release. Taking upstream's file and reapplying the distribution name keeps
 * the version current without a manual conflict.
 *
 * Git invokes `node enterprise/tools/merge-brand-package.mjs %O %A %B %L %P`;
 * the result replaces ours (`%A`). Registered by `enterprise/tools/setup-git.mjs`.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const ours = process.argv[3]
const theirs = process.argv[4]

if (ours === undefined || theirs === undefined) {
  process.stderr.write('merge-brand-package: expected %O %A %B %L %P\n')
  process.exit(2)
}

const branded = readFileSync(theirs, 'utf8').replace(/DeepSeek Harness(?! Plus)/gu, 'DeepSeek Harness Plus')
writeFileSync(ours, branded)
