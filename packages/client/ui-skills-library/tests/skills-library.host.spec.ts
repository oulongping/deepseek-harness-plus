/** Skill installation, provider serving, and enterprise-market submission for the skills library. */
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { installFromUpload } from '../src/host/install.js'
import { createSkillProvider } from '../src/host/provider.js'
import { SkillStore } from '../src/host/store.js'
import { installedSkillReports, listSkillSubmissions, packSkillBundle, submitSkill } from '../src/host/submission.js'

const roots: string[] = []

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

/** @returns a fresh temporary store directory. */
async function storeDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-skills-library-'))
  roots.push(directory)
  return directory
}

/** @param name - skill name. @param extra - extra frontmatter lines. @returns one SKILL.md document. */
function skillText(name: string, extra = ''): string {
  return `---\nname: ${name}\ndescription: Test skill ${name}\n${extra}---\n\n# ${name}\n\nBody of ${name}.\n`
}

/** @param text - file content. @returns its base64 upload form. */
function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64')
}

it('installs a skill and serves it through the skills provider', async () => {
  const store = new SkillStore(await storeDirectory())
  const record = installFromUpload(store, [{ path: 'SKILL.md', data: b64(skillText('alpha')) }])
  expect(record.name).toBe('alpha')
  const provider = createSkillProvider(store)
  const listed = await provider.list({})
  expect(listed).toHaveLength(1)
  const candidate = listed[0]
  expect(candidate).toMatchObject({ name: 'alpha', source: 'custom', provider: 'skills-library' })
  if (candidate === undefined) throw new Error('expected one installed skill candidate')
  const loaded = await provider.get(candidate, {})
  expect(loaded?.content).toContain('Body of alpha.')
  store.setSkillEnabled('alpha', false)
  expect(await provider.list({})).toHaveLength(0)
})

it('packs an installed skill and submits it to the enterprise market as a SKILL package', async () => {
  const root = await storeDirectory()
  const store = new SkillStore(root)
  installFromUpload(store, [
    { path: 'SKILL.md', data: b64(skillText('market-skill', 'version: 2.1.0\n')) },
    { path: 'references/a.md', data: b64('reference') },
  ])
  const record = store.getSkill('market-skill')
  if (record === undefined) throw new Error('expected the installed skill record')
  const bundle = packSkillBundle(store, record)
  expect(bundle.packageName).toBe('@skills/market-skill')
  expect(bundle.version).toBe('2.1.0')
  const archive = join(root, 'bundle.tgz')
  await writeFile(archive, bundle.content)
  const listing = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })
  expect(listing).toContain('package/package.json')
  expect(listing).toContain('package/index.js')
  expect(listing).toContain('package/skill/SKILL.md')
  expect(listing).toContain('package/skill/references/a.md')

  const requests: Array<{ url: string; init: RequestInit | undefined }> = []
  const serverRows: Array<Record<string, string>> = [
    { id: 'submission-0', name: '@skills/market-skill', version: '2.0.0', title: 'Market skill', status: 'APPROVED' },
    { id: 'submission-2', name: '@skills/other', version: '1.0.0', title: 'Other', status: 'APPROVED' },
  ]
  const fetchImpl = async (url: URL, init?: RequestInit): Promise<Response> => {
    requests.push({ url: String(url), init })
    if (init?.method === 'POST') {
      serverRows.unshift({
        id: 'submission-1', name: '@skills/market-skill', version: '2.1.0', status: 'REVIEW',
      })
      return new Response(JSON.stringify({
        id: 'submission-1', name: '@skills/market-skill', version: '2.1.0', status: 'REVIEW',
      }), { status: 201, headers: { 'content-type': 'application/json' } })
    }
    return new Response(JSON.stringify(serverRows), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const sessions = { issuer: 'http://auth.example', latest: () => ({ accessToken: 'token' }) }
  const receipt = await submitSkill(store, 'market-skill', { sessions, fetchImpl })
  expect(receipt).toMatchObject({ name: '@skills/market-skill', version: '2.1.0', status: 'REVIEW' })
  const form = requests.find(request => request.init?.method === 'POST')?.init?.body as FormData
  expect(form.get('type')).toBe('SKILL')
  expect(form.get('name')).toBe('@skills/market-skill')
  expect(form.get('version')).toBe('2.1.0')
  const status = await listSkillSubmissions(store, 'market-skill', { sessions, fetchImpl })
  expect(status).toMatchObject({ signedIn: true })
  expect(status.rows).toHaveLength(2)
  expect(status.rows[0]?.status).toBe('REVIEW')
  await expect(submitSkill(store, 'market-skill', { sessions: undefined, fetchImpl })).rejects.toThrow('企业认证')
  expect(installedSkillReports(store)).toEqual([{ name: '@skills/market-skill', version: '2.1.0' }])
})

it('rejects submitting a skill version that is not above its published version', async () => {
  const root = await storeDirectory()
  const store = new SkillStore(root)
  installFromUpload(store, [
    { path: 'SKILL.md', data: b64(skillText('market-skill', 'version: 1.5.0\n')) },
  ])
  const rows = [
    { id: 'submission-1', name: '@skills/market-skill', version: '2.0.0', title: 'Market skill', status: 'APPROVED' },
  ]
  let posted = false
  const fetchImpl = async (_url: URL, init?: RequestInit): Promise<Response> => {
    if (init?.method === 'POST') {
      posted = true
      return new Response(JSON.stringify({ id: 'submission-2', name: '@skills/market-skill', version: '1.5.0', status: 'REVIEW' }), { status: 201 })
    }
    return new Response(JSON.stringify(rows), { status: 200 })
  }
  const sessions = { issuer: 'http://auth.example', latest: () => ({ accessToken: 'token' }) }
  await expect(submitSkill(store, 'market-skill', { sessions, fetchImpl }))
    .rejects.toThrow('版本号不能低于已发布版本 2.0.0')
  expect(posted).toBe(false)
})
