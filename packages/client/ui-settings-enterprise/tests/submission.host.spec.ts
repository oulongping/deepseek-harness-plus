/** Packing and submitting an installed plugin for administrator review. */
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import {
  MAX_SUBMISSION_BYTES, PluginSubmissionError, listPluginSubmissions, packPluginDirectory, readSubmissionMetadata,
  resolveSubmissionPackageDir, submitInstalledPlugin, type SubmissionBundle, type SubmissionBundleManager,
  type SubmissionOptions, type SubmissionProfile,
} from '../src/submission.ts'

const roots: string[] = []

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

/** Manifest a realistic profile-installed plugin carries, without a legacy title field. */
const DEFAULT_MANIFEST = {
  name: '@acme/demo', version: '1.2.0', description: 'Demo plugin',
  dsh: { bundle: { patch: './cordis.patch.yml' } },
}

/** Locale metadata the client plugin manager reads for display text. */
const DEFAULT_LOCALES: Record<string, unknown> = {
  en: { meta: { title: 'Review demo', description: 'English demo plugin' } },
  zh: { meta: { title: '审核演示插件', description: '中文插件说明' } },
}

/** README the default fixture package carries. */
const DEFAULT_README = '# Demo\n\nLong introduction.\n'

/** @returns one temporary package directory with its manifest, locale files, README, and one built file. */
async function packageFixture(
  manifest: Record<string, unknown> = DEFAULT_MANIFEST,
  locales: Record<string, unknown> | null = DEFAULT_LOCALES,
  readme: string | null = DEFAULT_README,
): Promise<{ root: string; directory: string; profile: SubmissionProfile }> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-submission-'))
  roots.push(root)
  const directory = join(root, 'node_modules', '@acme', 'demo')
  await mkdir(join(directory, 'lib'), { recursive: true })
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(directory, 'lib', 'index.js'), 'export const value = 1\n')
  await writeFile(join(directory, 'cordis.patch.yml'), '- id: demo\n')
  if (readme !== null) await writeFile(join(directory, 'README.md'), readme)
  if (locales !== null) {
    await mkdir(join(directory, 'locale'), { recursive: true })
    for (const [language, content] of Object.entries(locales)) {
      await writeFile(join(directory, 'locale', `${language}.json`), JSON.stringify(content))
    }
  }
  const installAnchor = join(root, 'install', 'package.json')
  await mkdir(join(root, 'install'), { recursive: true })
  await writeFile(installAnchor, '{"name":"dsh"}')
  return { root, directory, profile: { dir: root, installAnchor } }
}

/** @param tarball - gzipped tar bytes. @returns entry name to file content. */
function tarEntries(tarball: Buffer): Map<string, Buffer> {
  const buffer = gunzipSync(tarball)
  const entries = new Map<string, Buffer>()
  let offset = 0
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512)
    if (header.every(byte => byte === 0)) break
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const size = Number.parseInt(header.subarray(124, 136).toString('utf8').trim(), 8)
    const dataStart = offset + 512
    entries.set(name, buffer.subarray(dataStart, dataStart + size))
    offset = dataStart + Math.ceil(size / 512) * 512
  }
  return entries
}

/** @param overrides - bundle facts to replace. @returns a manager returning one bundle. */
function manager(bundle: Partial<SubmissionBundle> = {}): SubmissionBundleManager {
  const row: SubmissionBundle = {
    name: '@acme/demo', installed: true, availability: 'profile', removable: true, ...bundle,
  }
  return { listBundles: async () => [row] }
}

it('resolves an installed package through the profile and reads its display metadata', async () => {
  const { directory, profile } = await packageFixture()
  expect(resolveSubmissionPackageDir('@acme/demo', profile)).toBe(directory)
  expect(resolveSubmissionPackageDir('@acme/absent', profile)).toBeUndefined()
  expect(await readSubmissionMetadata(directory)).toEqual({
    name: '@acme/demo', version: '1.2.0', title: '审核演示插件', description: '中文插件说明',
    detail: '# Demo\n\nLong introduction.',
  })
})

it('reads the locale detail Markdown file the client detail page shows', async () => {
  const { directory } = await packageFixture(DEFAULT_MANIFEST, {
    zh: { meta: { title: '审核演示插件', description: '中文插件说明', detail: join('docs', 'DETAIL.md') } },
  })
  await mkdir(join(directory, 'docs'), { recursive: true })
  await writeFile(join(directory, 'docs', 'DETAIL.md'), '\uFEFF---\ntitle: ignored\n---\n# 详细介绍\n\n正文。\n')
  expect((await readSubmissionMetadata(directory)).detail).toBe('# 详细介绍\n\n正文。')
})

it('uses English locale text, then the legacy manifest title, when Chinese is absent', async () => {
  const english = await packageFixture(DEFAULT_MANIFEST, { en: DEFAULT_LOCALES.en })
  expect(await readSubmissionMetadata(english.directory)).toEqual({
    name: '@acme/demo', version: '1.2.0', title: 'Review demo', description: 'English demo plugin',
    detail: '# Demo\n\nLong introduction.',
  })
  const legacy = await packageFixture({
    name: '@acme/demo', version: '1.2.0', description: 'Demo plugin',
    dsh: { bundle: { patch: './cordis.patch.yml', title: '演示插件' } },
  }, null)
  expect(await readSubmissionMetadata(legacy.directory)).toEqual({
    name: '@acme/demo', version: '1.2.0', title: '演示插件', description: 'Demo plugin',
    detail: '# Demo\n\nLong introduction.',
  })
})

it('ignores malformed locale files and falls back to the manifest text', async () => {
  const { directory } = await packageFixture({
    name: '@acme/demo', version: '1.2.0', description: 'Demo plugin', dsh: { bundle: {} },
  }, { zh: { meta: { title: 7 } } })
  await writeFile(join(directory, 'locale', 'en.json'), '{')
  expect(await readSubmissionMetadata(directory)).toEqual({
    name: '@acme/demo', version: '1.2.0', title: '@acme/demo', description: 'Demo plugin',
    detail: '# Demo\n\nLong introduction.',
  })
})

it('rejects manifests without identity or a bundle declaration', async () => {
  const unnamed = await packageFixture({ version: '1.0.0', dsh: { bundle: {} } })
  await expect(readSubmissionMetadata(unnamed.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  const plain = await packageFixture({ name: '@acme/demo', version: '1.0.0' })
  await expect(readSubmissionMetadata(plain.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  const broken = await packageFixture()
  await writeFile(join(broken.directory, 'package.json'), '{')
  await expect(readSubmissionMetadata(broken.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  await writeFile(join(broken.directory, 'package.json'), '[]')
  await expect(readSubmissionMetadata(broken.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  await writeFile(join(broken.directory, 'package.json'), '{"name":1,"version":"1.0.0","dsh":{"bundle":{}}}')
  await expect(readSubmissionMetadata(broken.directory)).rejects.toMatchObject({ code: 'invalid-package' })
})

it('falls back to the package name and an empty description', async () => {
  const { directory } = await packageFixture(
    { name: '@acme/demo', version: '1.0.0', dsh: { bundle: {} } },
    null,
    null,
  )
  expect(await readSubmissionMetadata(directory)).toEqual({
    name: '@acme/demo', version: '1.0.0', title: '@acme/demo', description: '', detail: '',
  })
})

it('packs the package files and skips dependencies and caches', async () => {
  const { directory } = await packageFixture()
  await mkdir(join(directory, 'node_modules'), { recursive: true })
  await writeFile(join(directory, 'node_modules', 'dependency.js'), 'ignored')
  await writeFile(join(directory, '.DS_Store'), 'ignored')
  await writeFile(join(directory, 'tsconfig.tsbuildinfo'), 'ignored')
  const tarball = await packPluginDirectory(directory)
  const entries = tarEntries(tarball)
  expect(entries.has('package/package.json')).toBe(true)
  expect(entries.get('package/lib/index.js')?.toString('utf8')).toContain('value = 1')
  expect(entries.has('package/node_modules/dependency.js')).toBe(false)
  expect(entries.has('package/.DS_Store')).toBe(false)
  expect(entries.has('package/tsconfig.tsbuildinfo')).toBe(false)
})

it('rewrites workspace dependency ranges to the installed package versions', async () => {
  const { root, directory } = await packageFixture({
    ...DEFAULT_MANIFEST,
    dependencies: { '@acme/dep': 'workspace:*', '@acme/ranged': 'workspace:^1.2.3', 'left-pad': '^1.3.0' },
    optionalDependencies: { '@acme/opt': 'workspace:^' },
    peerDependencies: { '@acme/peer': 'workspace:~' },
    devDependencies: { '@acme/dev': 'workspace:~' },
  })
  const installed: Record<string, string> = {
    '@acme/dep': '2.1.0', '@acme/ranged': '1.0.0', '@acme/opt': '3.0.0', '@acme/peer': '0.5.0',
  }
  for (const [name, version] of Object.entries(installed)) {
    const target = join(root, 'node_modules', ...name.split('/'))
    await mkdir(target, { recursive: true })
    await writeFile(join(target, 'package.json'), JSON.stringify({ name, version }))
  }
  const entries = tarEntries(await packPluginDirectory(directory))
  const manifest = JSON.parse(entries.get('package/package.json')!.toString('utf8')) as Record<string, Record<string, string>>
  expect(manifest.dependencies).toEqual({
    '@acme/dep': '2.1.0', '@acme/ranged': '^1.2.3', 'left-pad': '^1.3.0',
  })
  expect(manifest.optionalDependencies).toEqual({ '@acme/opt': '^3.0.0' })
  expect(manifest.peerDependencies).toEqual({ '@acme/peer': '~0.5.0' })
  expect(manifest.devDependencies).toEqual({ '@acme/dev': 'workspace:~' })
})

it('refuses workspace dependency ranges whose installed version is unknown or empty', async () => {
  const absent = await packageFixture({
    ...DEFAULT_MANIFEST, dependencies: { '@acme/absent': 'workspace:*' },
  })
  await expect(packPluginDirectory(absent.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  await expect(packPluginDirectory(absent.directory)).rejects.toThrow('@acme/absent')
  const empty = await packageFixture({
    ...DEFAULT_MANIFEST, dependencies: { '@acme/dep': 'workspace:' },
  })
  const target = join(empty.root, 'node_modules', '@acme', 'dep')
  await mkdir(target, { recursive: true })
  await writeFile(join(target, 'package.json'), JSON.stringify({ name: '@acme/dep', version: '1.0.0' }))
  await expect(packPluginDirectory(empty.directory)).rejects.toMatchObject({ code: 'invalid-package' })
  await expect(packPluginDirectory(empty.directory)).rejects.toThrow('@acme/dep')
})

it('refuses a package that exceeds the upload limit', async () => {
  const { directory } = await packageFixture()
  await writeFile(join(directory, 'large.bin'), Buffer.alloc(MAX_SUBMISSION_BYTES + 1))
  await expect(packPluginDirectory(directory)).rejects.toMatchObject({ code: 'too-large' })
})

it('refuses a file path that does not fit a ustar header', async () => {
  const { directory } = await packageFixture()
  await writeFile(join(directory, `${'a'.repeat(120)}.js`), 'export {}')
  await expect(packPluginDirectory(directory)).rejects.toMatchObject({ code: 'invalid-package' })
})

it('skips non-file entries and pads a file that fills whole blocks', async () => {
  const { directory } = await packageFixture()
  await writeFile(join(directory, 'exact.bin'), Buffer.alloc(512))
  await symlink(join(directory, 'lib', 'index.js'), join(directory, 'link.js'))
  const entries = tarEntries(await packPluginDirectory(directory))
  expect(entries.has('package/link.js')).toBe(false)
  expect(entries.get('package/exact.bin')?.length).toBe(512)
})

it('refuses a directory without a package manifest', async () => {
  const { directory } = await packageFixture()
  await rm(join(directory, 'package.json'))
  await expect(packPluginDirectory(directory)).rejects.toMatchObject({ code: 'invalid-package' })
})

it('resolves a package through the profile when the installation anchor misses', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-submission-profile-'))
  roots.push(root)
  await mkdir(join(root, 'install'), { recursive: true })
  await writeFile(join(root, 'install', 'package.json'), '{"name":"dsh"}')
  const directory = join(root, 'profile', 'node_modules', '@acme', 'demo')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'package.json'), '{"name":"@acme/demo","version":"1.0.0"}')
  expect(resolveSubmissionPackageDir('@acme/demo', {
    dir: join(root, 'profile'), installAnchor: join(root, 'install', 'package.json'),
  })).toBe(directory)
  expect(resolveSubmissionPackageDir('fs', {
    dir: join(root, 'profile'), installAnchor: join(root, 'install', 'package.json'),
  })).toBeUndefined()
})

it('submits an installed bundle with its package metadata', async () => {
  const { directory, profile } = await packageFixture()
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) =>
    new Response(JSON.stringify({ id: 'entry-1', name: '@acme/demo', version: '1.2.0', status: 'REVIEW' }), {
      status: 201, headers: { 'content-type': 'application/json' },
    }))
  const receipt = await submitInstalledPlugin('@acme/demo', {
    manager: manager(), profile, session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com', fetch,
  })
  expect(receipt).toEqual({ id: 'entry-1', name: '@acme/demo', version: '1.2.0', status: 'REVIEW' })
  expect(fetch).toHaveBeenCalledOnce()
  const [url, init] = fetch.mock.calls[0]!
  expect(url.href).toBe('https://auth.example.com/api/enterprise/plugin-submissions')
  expect((init.headers as Record<string, string>).authorization).toBe('Bearer token-1')
  const form = init.body as FormData
  expect(form.get('name')).toBe('@acme/demo')
  expect(form.get('version')).toBe('1.2.0')
  expect(form.get('title')).toBe('审核演示插件')
  expect(form.get('description')).toBe('中文插件说明')
  expect(form.get('detail')).toBe('# Demo\n\nLong introduction.')
  const file = form.get('file') as File
  expect(file.name).toBe('acme-demo-1.2.0.tgz')
  const entries = tarEntries(Buffer.from(await file.arrayBuffer()))
  expect(entries.has('package/package.json')).toBe(true)
  expect(directory).toBeTruthy()
})

it('refuses every bundle this profile does not own', async () => {
  const { profile } = await packageFixture()
  const options: SubmissionOptions = {
    manager: undefined, profile, session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com',
    fetch: vi.fn(),
  }
  await expect(submitInstalledPlugin('@acme/demo', options)).rejects.toMatchObject({ code: 'plugin-manager-unavailable' })
  await expect(submitInstalledPlugin('  ', { ...options, manager: manager() }))
    .rejects.toMatchObject({ code: 'invalid-name' })
  await expect(submitInstalledPlugin('@acme/demo', { ...options, manager: manager(), profile: undefined }))
    .rejects.toMatchObject({ code: 'profile-unavailable' })
  await expect(submitInstalledPlugin('@acme/demo', { ...options, manager: manager(), session: undefined }))
    .rejects.toMatchObject({ code: 'signed-out' })
  for (const bundle of [
    { installed: false }, { availability: 'installation' as const },
    { availability: 'missing' as const }, { removable: false },
  ]) {
    await expect(submitInstalledPlugin('@acme/demo', { ...options, manager: manager(bundle) }))
      .rejects.toMatchObject({ code: 'not-submittable' })
  }
  await expect(submitInstalledPlugin('@acme/absent', { ...options, manager: manager() }))
    .rejects.toMatchObject({ code: 'not-submittable' })
})

it('refuses a package whose manifest names another package', async () => {
  const { profile } = await packageFixture({ name: '@acme/other', version: '1.0.0', dsh: { bundle: {} } })
  const options: SubmissionOptions = {
    manager: manager(), profile, session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com', fetch: vi.fn(),
  }
  await expect(submitInstalledPlugin('@acme/demo', options)).rejects.toMatchObject({ code: 'invalid-package' })
})

it('refuses an installed bundle whose directory cannot be resolved', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-submission-missing-'))
  roots.push(root)
  await mkdir(join(root, 'install'), { recursive: true })
  await writeFile(join(root, 'install', 'package.json'), '{"name":"dsh"}')
  const options: SubmissionOptions = {
    manager: manager(),
    profile: { dir: join(root, 'profile'), installAnchor: join(root, 'install', 'package.json') },
    session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com', fetch: vi.fn(),
  }
  await expect(submitInstalledPlugin('@acme/demo', options)).rejects.toMatchObject({ code: 'not-submittable' })
})

it('submits a package without a description', async () => {
  const { profile } = await packageFixture(
    { name: '@acme/demo', version: '1.2.0', dsh: { bundle: {} } },
    null,
    null,
  )
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) =>
    new Response(JSON.stringify({ id: 'entry-1', status: 'REVIEW' }), { status: 201 }))
  const receipt = await submitInstalledPlugin('@acme/demo', {
    manager: manager(), profile, session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com', fetch,
  })
  expect(receipt).toEqual({ id: 'entry-1', name: '@acme/demo', version: '1.2.0', status: 'REVIEW' })
  const form = fetch.mock.calls[0]![1].body as FormData
  expect(form.get('description')).toBeNull()
})

it('reports a rejected upload with the console message', async () => {
  const { profile } = await packageFixture()
  const options: SubmissionOptions = {
    manager: manager(), profile, session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com',
    fetch: vi.fn(async () => new Response(JSON.stringify({ error: '该版本已在审核中' }), { status: 409 })),
  }
  await expect(submitInstalledPlugin('@acme/demo', options))
    .rejects.toMatchObject({ code: 'rejected', message: '该版本已在审核中' })
  const messageOnly: SubmissionOptions = {
    ...options, fetch: vi.fn(async () => new Response(JSON.stringify({ message: '来自管理端' }), { status: 409 })),
  }
  await expect(submitInstalledPlugin('@acme/demo', messageOnly))
    .rejects.toMatchObject({ code: 'rejected', message: '来自管理端' })
  const emptyMessage: SubmissionOptions = {
    ...options, fetch: vi.fn(async () => new Response(JSON.stringify({ message: '' }), { status: 409 })),
  }
  await expect(submitInstalledPlugin('@acme/demo', emptyMessage))
    .rejects.toMatchObject({ code: 'rejected', message: '提交失败（409）' })
  const silent: SubmissionOptions = {
    ...options, fetch: vi.fn(async () => new Response(null, { status: 500 })),
  }
  await expect(submitInstalledPlugin('@acme/demo', silent))
    .rejects.toMatchObject({ code: 'rejected', message: '提交失败（500）' })
  const offline: SubmissionOptions = {
    ...options, fetch: vi.fn(async () => { throw new Error('offline') }),
  }
  await expect(submitInstalledPlugin('@acme/demo', offline))
    .rejects.toMatchObject({ code: 'rejected' })
  const malformed: SubmissionOptions = {
    ...options, fetch: vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 201 })),
  }
  await expect(submitInstalledPlugin('@acme/demo', malformed))
    .rejects.toMatchObject({ code: 'invalid-response' })
  expect(new PluginSubmissionError('rejected', 'x').code).toBe('rejected')
})

it('lists the signed-in account plugin submissions and drops malformed rows', async () => {
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) => new Response(JSON.stringify([
    {
      id: 'entry-1', name: '@acme/demo', version: '1.2.0', title: 'Demo', status: 'REVIEW',
      submittedAt: '2026-01-01T00:00:00Z', updatedAt: null,
    },
    { name: 42 },
  ]), { status: 200 }))
  const rows = await listPluginSubmissions({
    session: { accessToken: 'token-1' }, issuer: 'https://auth.example.com', fetch,
  })
  expect(rows).toEqual([{
    id: 'entry-1', name: '@acme/demo', version: '1.2.0', title: 'Demo', status: 'REVIEW',
    submittedAt: '2026-01-01T00:00:00Z', updatedAt: null,
  }])
  const request = fetch.mock.calls[0]!
  expect(request[0].href).toBe('https://auth.example.com/api/enterprise/plugin-submissions')
  expect(request[1]).toMatchObject({
    method: 'GET',
    headers: { authorization: 'Bearer token-1', accept: 'application/json' },
  })
})
