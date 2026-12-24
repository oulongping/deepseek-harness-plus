/**
 * Git merge driver for hybrid documentation whose fork change lives only
 * inside the generator-owned region between `BEGIN GENERATED` and `END
 * GENERATED` markers.
 *
 * Git invokes `node enterprise/tools/merge-generated-region.mjs %O %A %B %L %P`.
 * The driver takes upstream's copy and lets reconciliation regenerate the
 * region; it refuses the merge when this clone also changed text outside the
 * markers, because that change must be merged by hand.
 *
 * Registered by `enterprise/tools/setup-git.mjs` as `merge.generated-region.driver`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { mergeGeneratedRegion } from './generated-region.mjs'

const [basePath, oursPath, theirsPath] = process.argv.slice(2)
const filePath = process.argv[6]

if (basePath === undefined || oursPath === undefined || theirsPath === undefined || filePath === undefined) {
  process.stderr.write('merge-generated-region: expected %O %A %B %L %P\n')
  process.exit(2)
}

const merged = mergeGeneratedRegion(
  readFileSync(basePath, 'utf8'),
  readFileSync(oursPath, 'utf8'),
  readFileSync(theirsPath, 'utf8'),
)
if (merged === undefined) {
  process.stderr.write(
    `merge-generated-region: ${filePath} has changes outside its generated region since the merge base; resolve this conflict by hand\n`,
  )
  process.exit(1)
}
writeFileSync(oursPath, merged)
