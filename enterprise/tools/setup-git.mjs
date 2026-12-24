/**
 * Configure the private-fork merge drivers and conflict-resolution helpers in this clone.
 *
 * `.gitattributes` names `merge=ours`, `merge=brand`, and `merge=generated-region`;
 * git resolves driver commands from repository config, which does not travel
 * with a clone. `rerere` replays earlier resolutions for the recurring conflicts
 * across stacked upstream merges, and `zdiff3` keeps the merge base visible.
 * postinstall runs this so a fresh checkout keeps the merge policy.
 */
import { spawnSync } from 'node:child_process'

const DRIVERS = [
  ['merge.ours.driver', 'true'],
  ['merge.brand.driver', 'node enterprise/tools/merge-brand.mjs %O %A %B %L %P'],
  ['merge.generated-region.driver', 'node enterprise/tools/merge-generated-region.mjs %O %A %B %L %P'],
]

const SETTINGS = [
  ['rerere.enabled', 'true'],
  ['rerere.autoupdate', 'true'],
  ['merge.conflictStyle', 'zdiff3'],
]

const probe = spawnSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' })
if (probe.status !== 0) process.exit(0)

for (const [key, value] of [...DRIVERS, ...SETTINGS]) {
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
