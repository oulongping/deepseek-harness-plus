import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const driver = join(root, 'enterprise/tools/merge-generated-region.mjs')
const filePath = 'docs/subsystems/tools.md'
const temporaryDirectories: string[] = []

const page = (prose: string, region: string): string => [
  '# Tools',
  '',
  prose,
  '',
  '<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->',
  region,
  '<!-- END GENERATED cordis-surface -->',
  '',
].join('\n')

/** Create a temporary directory holding base, ours, and theirs inputs for one driver run. */
function inputs(base: string, ours: string, theirs: string): {
  readonly dir: string
  readonly basePath: string
  readonly oursPath: string
  readonly theirsPath: string
} {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-merge-generated-region-'))
  temporaryDirectories.push(dir)
  const basePath = join(dir, 'base')
  const oursPath = join(dir, 'ours')
  const theirsPath = join(dir, 'theirs')
  writeFileSync(basePath, base)
  writeFileSync(oursPath, ours)
  writeFileSync(theirsPath, theirs)
  return { dir, basePath, oursPath, theirsPath }
}

/** Run the merge driver against three input files. */
function runDriver(basePath: string, oursPath: string, theirsPath: string, path = filePath) {
  return spawnSync(process.execPath, [driver, basePath, oursPath, theirsPath, '7', path], {
    cwd: root,
    encoding: 'utf8',
  })
}

afterEach(() => {
  for (const dir of temporaryDirectories.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('merge-generated-region driver', () => {
  it('takes upstream content when ours differs only inside the generated region', () => {
    const { basePath, oursPath, theirsPath } = inputs(
      page('Shared prose.', 'base region'),
      page('Shared prose.', 'fork region'),
      page('Updated upstream prose.', 'upstream region'),
    )
    const result = runDriver(basePath, oursPath, theirsPath)
    expect(result.status).toBe(0)
    expect(readFileSync(oursPath, 'utf8')).toBe(page('Updated upstream prose.', 'upstream region'))
  })

  it('refuses the merge when ours changed text outside the generated region', () => {
    const { basePath, oursPath, theirsPath } = inputs(
      page('Shared prose.', 'base region'),
      page('Fork prose.', 'fork region'),
      page('Updated upstream prose.', 'upstream region'),
    )
    const before = readFileSync(oursPath, 'utf8')
    const result = runDriver(basePath, oursPath, theirsPath)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('has changes outside its generated region')
    expect(readFileSync(oursPath, 'utf8')).toBe(before)
  })

  it('refuses the merge when a side has no generated region markers', () => {
    const { basePath, oursPath, theirsPath } = inputs('plain base\n', 'plain ours\n', 'plain theirs\n')
    const result = runDriver(basePath, oursPath, theirsPath)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('has changes outside its generated region')
  })

  it('reports a usage error when arguments are missing', () => {
    const result = spawnSync(process.execPath, [driver], { cwd: root, encoding: 'utf8' })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('expected %O %A %B %L %P')
  })
})
