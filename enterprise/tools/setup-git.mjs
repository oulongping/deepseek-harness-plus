/**
 * Configure the private-fork merge drivers in this clone.
 *
 * `.gitattributes` names `merge=ours` and `merge=brand`; git resolves driver
 * commands from repository config, which does not travel with a clone.
 * postinstall runs this so a fresh checkout keeps the merge policy.
 */
import { spawnSync } from 'node:child_process'

const DRIVERS = [
  ['merge.ours.driver', 'true'],
  ['merge.brand.driver', 'node enterprise/tools/merge-brand.mjs %O %A %B %L %P'],
]

const probe = spawnSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' })
if (probe.status !== 0) process.exit(0)

for (const [key, value] of DRIVERS) {
  const current = spawnSync('git', ['config', '--local', '--get', key], { encoding: 'utf8' })
  if (current.status === 0 && current.stdout.trim() === value) continue
  const set = spawnSync('git', ['config', '--local', key, value], { stdio: 'inherit' })
  if (set.status !== 0) process.exit(set.status ?? 1)
}

const legacy = 'merge.brand-package.driver'
const legacyValue = spawnSync('git', ['config', '--local', '--get', legacy], { encoding: 'utf8' })
if (legacyValue.status === 0) {
  spawnSync('git', ['config', '--local', '--unset-all', legacy], { stdio: 'ignore' })
}
