/**
 * Configure the private-fork merge drivers in this clone.
 *
 * `.gitattributes` names `merge=ours` and `merge=brand-package`; git resolves
 * driver commands from repository config, which does not travel with a clone.
 * postinstall runs this so a fresh checkout keeps the merge policy.
 */
import { spawnSync } from 'node:child_process'

const DRIVERS = [
  ['merge.ours.driver', 'true'],
  ['merge.brand-package.driver', 'node enterprise/tools/merge-brand-package.mjs %O %A %B %L %P'],
]

const probe = spawnSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' })
if (probe.status !== 0) process.exit(0)

for (const [key, value] of DRIVERS) {
  const current = spawnSync('git', ['config', '--local', '--get', key], { encoding: 'utf8' })
  if (current.status === 0 && current.stdout.trim() === value) continue
  const set = spawnSync('git', ['config', '--local', key, value], { stdio: 'inherit' })
  if (set.status !== 0) process.exit(set.status ?? 1)
}
