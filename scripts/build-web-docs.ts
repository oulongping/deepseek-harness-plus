/**
 * Build the Chinese documentation site for the shipped Web/Desktop client and
 * copy it into the Web frontend's public assets. The generated tree stays out
 * of Git; an unchanged source tree skips the VitePress rebuild.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const websiteDist = join(root, 'website/.dist')
const target = join(root, 'apps/web/public/docs')
const stamp = join(target, '.dsh-docs-stamp')
const skipDirectories = new Set(['.dist', '.generated', '.cache', 'node_modules'])

/** One source file whose content participates in the rebuild fingerprint. */
interface SourceFile {
  readonly path: string
  readonly size: number
  readonly mtimeMs: number
}

/** @param path - directory to walk. @returns its files except generated trees. */
async function walk(path: string): Promise<SourceFile[]> {
  const files: SourceFile[] = []
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || skipDirectories.has(entry.name)) continue
    const child = join(path, entry.name)
    if (entry.isDirectory()) files.push(...await walk(child))
    else if (entry.isFile()) {
      const details = await stat(child)
      files.push({ path: child.slice(root.length + 1), size: details.size, mtimeMs: details.mtimeMs })
    }
  }
  return files
}

/** @returns the fingerprint of documentation sources and the build environment. */
async function fingerprint(): Promise<string> {
  const files = [
    ...await walk(join(root, 'docs')),
    ...await walk(join(root, 'website')),
    await sourceFile('scripts/project-doc-site.ts'),
    await sourceFile('scripts/build-web-docs.ts'),
  ].toSorted((left, right) => left.path.localeCompare(right.path))
  const hash = createHash('sha1')
  hash.update(JSON.stringify({ base: '/docs/', locale: 'zh' }))
  for (const file of files) hash.update(`${file.path}\u0000${String(file.size)}\u0000${String(file.mtimeMs)}\n`)
  return hash.digest('hex')
}

/** Run the documentation site build with the embedded base and Chinese locale. */
function buildDocs(): void {
  const packageManager = process.env.npm_execpath
  if (packageManager === undefined || packageManager === '') {
    throw new Error('build-web-docs: run this script through pnpm')
  }
  execFileSync(process.execPath, [packageManager, '--filter', '@deepseek-ai/website', 'run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, DOCS_BASE: '/docs/', DOCS_LOCALE: 'zh' },
  })
}

/** @param path - repository-relative source path. @returns its fingerprint input. */
async function sourceFile(path: string): Promise<SourceFile> {
  const details = await stat(join(root, path))
  return { path, size: details.size, mtimeMs: details.mtimeMs }
}

/** Remove generated language trees that a Chinese-only build must not ship. */
async function assertChineseOnly(): Promise<void> {
  const entries = await readdir(websiteDist)
  if (entries.includes('en')) throw new Error('build-web-docs: the Chinese-only build emitted an en/ tree')
  if (!entries.includes('index.html')) throw new Error('build-web-docs: the documentation build emitted no index.html')
}

async function main(): Promise<void> {
  const current = await fingerprint()
  try {
    const previous = (await readFile(stamp, 'utf8')).trim()
    if (previous === current && (await stat(join(target, 'index.html'))).isFile()) {
      console.log('build-web-docs: documentation is up to date')
      return
    }
  } catch {
    // A missing stamp or index rebuilds the site; both are generated outputs.
  }
  const startedAt = Date.now()
  buildDocs()
  await assertChineseOnly()
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  await cp(websiteDist, target, { recursive: true })
  await writeFile(stamp, `${current}\n`)
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1)
  console.log(`build-web-docs: embedded Chinese documentation in ${elapsed}s`)
}

await main()
