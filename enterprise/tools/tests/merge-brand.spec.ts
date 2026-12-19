import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')
const driver = join(root, 'enterprise/tools/merge-brand.mjs')
const brandPath = 'packages/client/locale/src/locales/en.ts'
const temporaryDirectories: string[] = []

/** Create a temporary directory holding base, ours, and theirs inputs for one driver run. */
function inputs(base: string, ours: string, theirs: string): {
  readonly dir: string
  readonly basePath: string
  readonly oursPath: string
  readonly theirsPath: string
} {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-merge-brand-'))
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
function runDriver(basePath: string, oursPath: string, theirsPath: string, path = brandPath) {
  return spawnSync(process.execPath, [driver, basePath, oursPath, theirsPath, '7', path], {
    cwd: root,
    encoding: 'utf8',
  })
}

afterEach(() => {
  for (const dir of temporaryDirectories.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('merge-brand driver', () => {
  it('takes upstream content and reapplies the branding when ours is only branded base', () => {
    const { basePath, oursPath, theirsPath } = inputs(
      'export const title = \'DeepSeek Harness\'\n',
      'export const title = \'DeepSeek Harness Plus\'\n',
      'export const title = \'DeepSeek Harness\'\nexport const added = true\n',
    )
    const result = runDriver(basePath, oursPath, theirsPath)
    expect(result.status).toBe(0)
    expect(readFileSync(oursPath, 'utf8')).toBe(
      'export const title = \'DeepSeek Harness Plus\'\nexport const added = true\n',
    )
  })

  it('refuses the merge when ours changed beyond branding', () => {
    const { basePath, oursPath, theirsPath } = inputs(
      'export const title = \'DeepSeek Harness\'\n',
      'export const title = \'DeepSeek Harness Plus\'\nexport const localOnly = true\n',
      'export const title = \'DeepSeek Harness\'\nexport const added = true\n',
    )
    const before = readFileSync(oursPath, 'utf8')
    const result = runDriver(basePath, oursPath, theirsPath)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('has changes beyond branding')
    expect(readFileSync(oursPath, 'utf8')).toBe(before)
  })

  it('applies only file rules to skipCommon paths', () => {
    const path = 'docs/user/guide/index.zh.md'
    const { basePath, oursPath, theirsPath } = inputs(
      'DeepSeek Harness [run](../../../README.zh.md#run)\n',
      'DeepSeek Harness [run](../../../README.md#run)\n',
      'DeepSeek Harness [run](../../../README.zh.md#run)\nUpdated.\n',
    )
    const result = runDriver(basePath, oursPath, theirsPath, path)
    expect(result.status).toBe(0)
    expect(readFileSync(oursPath, 'utf8')).toBe(
      'DeepSeek Harness [run](../../../README.md#run)\nUpdated.\n',
    )
  })

  it('reports a usage error when arguments are missing', () => {
    const result = spawnSync(process.execPath, [driver], { cwd: root, encoding: 'utf8' })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('expected %O %A %B %L %P')
  })
})
