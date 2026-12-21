import crypto from 'node:crypto'
import { fetchBytes, fetchText } from './net.js'
import { isZip, unzip } from './zip.js'
import { isSkillName, parseSkillMarkdown } from './frontmatter.js'

const REPO_HOSTS = { 'github.com': 'github', 'gitlab.com': 'gitlab' }
const CACHE_TTL_MS = 5 * 60 * 1000
/** @type {Map<string, { at: number, data: any }>} */
const cache = new Map()

function encodePath(path) {
  return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/')
}

function rawRepoUrl(repo, ref, path) {
  const refPath = String(ref).split('/').map(encodeURIComponent).join('/')
  if (repo.provider === 'github') {
    return `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${refPath}/${encodePath(path)}`
  }
  return `https://gitlab.com/${repo.owner}/${repo.repo}/-/raw/${refPath}/${encodePath(path)}`
}

function refsFor(explicit, sourceRef) {
  if (explicit) return [String(explicit)]
  if (sourceRef) return [String(sourceRef)]
  return ['main', 'master']
}

function repoFromInput(input) {
  if (typeof input !== 'string') return null
  let value = input.trim()
  if (!value) return null
  if (/^git\+/i.test(value)) value = value.slice(4)

  const scp = value.match(/^git@([^:]+):(.+?)(?:\.git)?$/)
  if (scp) {
    const host = scp[1].toLowerCase()
    const provider = REPO_HOSTS[host]
    if (!provider) return null
    const segs = scp[2].split('/').filter(Boolean)
    if (segs.length < 2) return null
    return { provider, host, owner: segs[0], repo: segs[1].replace(/\.git$/i, '') }
  }

  let u
  try { u = new URL(value) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'ssh:') return null
  if (u.username || u.password) return null
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  const provider = REPO_HOSTS[host]
  if (!provider) return null
  const segs = u.pathname.split('/').filter(Boolean)
  if (segs.length < 2) return null
  return { provider, host, owner: segs[0], repo: segs[1].replace(/\.git$/i, '') }
}

function safeIndexPath(value) {
  const raw = String(value || '').replace(/\\/g, '/').replace(/^\.\//, '')
  if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) throw new Error('索引内的路径必须是相对路径')
  const segs = raw.split('/').filter((part) => part !== '' && part !== '.')
  if (!segs.length || segs.some((part) => part === '..')) throw new Error('索引内的路径不能包含 ..')
  if (segs.some((part) => part.includes('\0'))) throw new Error('索引内的路径无效')
  return segs.join('/')
}

/**
 * Normalize a user-entered discovery source address.
 * A direct JSON URL or a GitHub/GitLab repository address is accepted.
 */
export function normalizeSourceInput(rawInput, pathInput, refInput) {
  const raw = String(rawInput || '').trim()
  if (!raw) throw new Error('请填写发现源地址')

  const gitPrefixed = /^git\+/i.test(raw)
  let kind = 'json'
  let repo = null
  let urlObj = null
  let queryPath = ''
  let queryRef = ''

  const scp = raw.match(/^git@([^:]+):(.+?)(?:\.git)?$/)
  if (scp) {
    const host = scp[1].toLowerCase()
    if (!REPO_HOSTS[host]) throw new Error('目前支持 JSON 地址以及 GitHub / GitLab 仓库地址')
    const segs = scp[2].split('/').filter(Boolean)
    if (segs.length !== 2) throw new Error('Git 仓库地址应指向仓库根目录，例如 git@github.com:owner/repo.git')
    repo = { provider: REPO_HOSTS[host], host, owner: segs[0], repo: segs[1].replace(/\.git$/i, '') }
    kind = 'git'
    urlObj = new URL(`https://${host}/${repo.owner}/${repo.repo}`)
  } else {
    const candidate = gitPrefixed ? raw.slice(4) : raw
    let u
    try { u = new URL(candidate) } catch {
      throw new Error('地址格式不正确：请输入 http(s) 链接或 Git 仓库地址')
    }
    if (u.protocol === 'ssh:') {
      if (!gitPrefixed) throw new Error('地址格式不正确：请输入 http(s) 链接或 Git 仓库地址')
      const host = u.hostname.toLowerCase().replace(/^www\./, '')
      const provider = REPO_HOSTS[host]
      if (!provider) throw new Error('目前支持 JSON 地址以及 GitHub / GitLab 仓库地址')
      const segs = u.pathname.split('/').filter(Boolean)
      if (segs.length < 2) throw new Error('Git 仓库地址格式不正确')
      repo = { provider, host, owner: segs[0], repo: segs[1].replace(/\.git$/i, '') }
      kind = 'git'
      urlObj = new URL(`https://${host}/${repo.owner}/${repo.repo}`)
    } else {
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('地址只支持 http 或 https')
      if (u.username || u.password) throw new Error('地址不能包含用户名或密码')
      if (u.hash) throw new Error('地址不能包含 # 片段')
      const host = u.hostname.toLowerCase().replace(/^www\./, '')
      const segs = u.pathname.split('/').filter(Boolean)
      if (REPO_HOSTS[host] && segs.length === 2) {
        repo = { provider: REPO_HOSTS[host], host, owner: segs[0], repo: segs[1].replace(/\.git$/i, '') }
        kind = 'git'
        queryPath = u.searchParams.get('path') || ''
        queryRef = u.searchParams.get('ref') || ''
        urlObj = new URL(`https://${host}/${repo.owner}/${repo.repo}`)
      } else if (gitPrefixed) {
        throw new Error('Git 仓库地址应指向仓库根目录，例如 https://github.com/owner/repo')
      } else {
        urlObj = u
      }
    }
  }

  if (kind === 'git') {
    const explicitPath = String(pathInput || queryPath || '').trim()
    const finalPath = safeIndexPath(explicitPath || 'index.json')
    const finalRef = String(refInput || queryRef || '').trim()
    if (finalRef && (/[\s\0]/.test(finalRef) || finalRef.startsWith('-'))) throw new Error('Git 引用格式不正确')
    const display = `${repo.provider}:${repo.owner}/${repo.repo}`
    return {
      kind, url: urlObj.href.replace(/\/$/, ''), host: repo.host,
      provider: repo.provider, owner: repo.owner, repo: repo.repo,
      path: finalPath, ref: finalRef, display,
      autoDiscover: !explicitPath,
    }
  }

  const clean = new URL(urlObj.href)
  clean.hash = ''
  const host = clean.hostname.toLowerCase().replace(/^www\./, '')
  const authority = clean.port ? `${host}:${clean.port}` : host
  const display = authority + clean.pathname.replace(/\/$/, '')
  return { kind, url: clean.href, host, display: display || authority, path: '', ref: '', autoDiscover: false }
}

export function sourceDuplicateKey(normOrSource) {
  if (normOrSource.kind === 'json') return `json|${normOrSource.url}`
  return `git|${normOrSource.url}|${normOrSource.path || ''}|${normOrSource.ref || ''}`
}

export function createSourceRecord(norm) {
  return {
    id: 'src-' + crypto.randomBytes(6).toString('hex'),
    kind: norm.kind,
    url: norm.url,
    host: norm.host,
    provider: norm.provider,
    owner: norm.owner,
    repo: norm.repo,
    path: norm.path,
    ref: norm.ref,
    display: norm.display,
    autoDiscover: norm.autoDiscover === true,
    title: norm.display,
    description: '',
    error: '',
    createdAt: new Date().toISOString(),
  }
}

export function clearSourceCache(id) {
  cache.delete(id)
}

function sourceIndexUrls(source) {
  if (source.kind === 'json') return [source.url]
  const repo = { provider: source.provider, owner: source.owner, repo: source.repo }
  return refsFor('', source.ref).map((ref) => rawRepoUrl(repo, ref, source.path || 'index.json'))
}

function parseEntryFile(raw, source, indexUrl, name) {
  const explicit = raw.url !== undefined ? raw.url : raw.skillUrl
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
    const value = String(explicit).trim()
    if (/^https?:\/\//i.test(value)) {
      const u = new URL(value)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('技能地址只支持 http(s)')
      return { urls: [u.href] }
    }
    if (source.kind === 'git') {
      return {
        repo: { provider: source.provider, owner: source.owner, repo: source.repo },
        path: safeIndexPath(value),
        refs: refsFor(raw.ref ? String(raw.ref) : '', source.ref),
      }
    }
    const u = new URL(value, indexUrl)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('技能地址只支持 http(s)')
    return { urls: [u.href] }
  }

  if (raw.repository !== undefined && raw.repository !== null && String(raw.repository).trim() !== '') {
    const repo = repoFromInput(String(raw.repository))
    if (!repo) throw new Error('repository 不是支持的 GitHub / GitLab 仓库地址')
    return {
      repo,
      path: safeIndexPath(raw.path !== undefined ? String(raw.path) : `${name}/SKILL.md`),
      refs: refsFor(raw.ref ? String(raw.ref) : '', source.kind === 'git' ? source.ref : ''),
    }
  }

  if (source.kind === 'git') {
    return {
      repo: { provider: source.provider, owner: source.owner, repo: source.repo },
      path: safeIndexPath(raw.path !== undefined ? String(raw.path) : `${name}/SKILL.md`),
      refs: refsFor(raw.ref ? String(raw.ref) : '', source.ref),
    }
  }

  const path = raw.path !== undefined && String(raw.path).trim() !== '' ? String(raw.path) : `skills/${name}/SKILL.md`
  const u = new URL(path, indexUrl)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('技能地址只支持 http(s)')
  return { urls: [u.href] }
}

function parseIndex(text, source, indexUrl) {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new Error('索引不是合法的 JSON') }
  const root = Array.isArray(parsed) ? { skills: parsed } : parsed
  if (!root || typeof root !== 'object' || Array.isArray(root)) throw new Error('索引格式无效：应为包含 skills 数组的 JSON 对象')
  if (!Array.isArray(root.skills)) throw new Error('索引格式无效：缺少 skills 数组')

  const title = typeof root.title === 'string' ? root.title.trim() : ''
  const description = typeof root.description === 'string' ? root.description.trim() : ''
  const skills = []
  const seen = new Set()
  let skipped = 0

  for (const raw of root.skills.slice(0, 1000)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { skipped++; continue }
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!isSkillName(name) || seen.has(name)) { skipped++; continue }
    try {
      const file = parseEntryFile(raw, source, indexUrl, name)
      seen.add(name)
      const tags = Array.isArray(raw.tags)
        ? raw.tags.map(String).filter(Boolean).slice(0, 20)
        : (typeof raw.tags === 'string' ? raw.tags.split(',').map((item) => item.trim()).filter(Boolean).slice(0, 20) : [])
      skills.push({
        name,
        title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : name,
        description: typeof raw.description === 'string' ? raw.description.trim() : (typeof raw.summary === 'string' ? raw.summary.trim() : ''),
        version: typeof raw.version === 'string' || typeof raw.version === 'number' ? String(raw.version) : '',
        author: typeof raw.author === 'string' ? raw.author.trim() : '',
        category: typeof raw.category === 'string' ? raw.category.trim() : '',
        tags,
        _file: file,
      })
    } catch {
      skipped++
    }
  }

  return {
    title,
    description,
    skills,
    skipped,
    fetchedAt: new Date().toISOString(),
    url: indexUrl,
  }
}

export async function fetchSourceIndex(source, { refresh = false } = {}) {
  const now = Date.now()
  if (!refresh) {
    const cached = cache.get(source.id)
    if (cached && now - cached.at < CACHE_TTL_MS) return cached.data
  }

  const urls = sourceIndexUrls(source)
  let lastError = null
  for (const url of urls) {
    try {
      const text = await fetchText(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 })
      const data = parseIndex(text, source, url)
      cache.set(source.id, { at: Date.now(), data })
      return data
    } catch (err) {
      lastError = err
    }
  }

  if (source.kind === 'git' && source.autoDiscover === true && source.provider === 'github') {
    try {
      const data = await discoverGithubSkills(source)
      cache.set(source.id, { at: Date.now(), data })
      return data
    } catch (autoError) {
      const detail = lastError && lastError.message ? lastError.message : '未知错误'
      throw new Error(`无法读取索引：${detail}；自动发现也失败：${autoError && autoError.message ? autoError.message : autoError}`)
    }
  }

  const detail = lastError && lastError.message ? lastError.message : '未知错误'
  const tried = urls.length > 1 ? `（已尝试 ${urls.length} 个地址）` : ''
  throw new Error(`无法读取此索引：${detail}${tried}`)
}

function isIgnoredRepoPath(path) {
  const segs = String(path).split('/')
  return segs.some((part) => part === 'node_modules' || part === '.git' || part === 'dist' || part === 'build' || part === 'vendor' || part === '__MACOSX')
}

const archiveCache = new Map()

/**
 * Download and extract a GitHub branch archive, caching small archives for a
 * short while so discovery and the follow-up install share one download.
 * @returns {Promise<{ path: string, data: Buffer }[]>}
 */
export async function readGithubArchive(repo, ref) {
  if (!repo || repo.provider !== 'github') throw new Error('仅支持 GitHub 仓库归档')
  const key = `${repo.owner}/${repo.repo}@${ref}`
  const cached = archiveCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.files
  const archive = await fetchBytes(
    `https://codeload.github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/zip/refs/heads/${encodeURIComponent(ref)}`,
    { maxBytes: 24 * 1024 * 1024, timeoutMs: 30000, accept: 'application/zip, */*' },
  )
  if (!isZip(archive)) throw new Error('仓库归档不是有效的 zip')
  const files = unzip(archive, { maxFiles: 5000, maxTotalBytes: 128 * 1024 * 1024, maxEntryBytes: 24 * 1024 * 1024 })
  const totalBytes = files.reduce((sum, file) => sum + file.data.length, 0)
  if (totalBytes <= 40 * 1024 * 1024) {
    archiveCache.set(key, { at: Date.now(), files })
    while (archiveCache.size > 2) archiveCache.delete(archiveCache.keys().next().value)
  }
  return files
}

/**
 * Discover skills in a GitHub repository without an index file: download the
 * branch archive from codeload (no GitHub API rate limit), find SKILL.md files
 * and read their frontmatter. Used only when the repository has no index.json.
 */
async function discoverGithubSkills(source) {
  let lastError = null
  const repo = { provider: 'github', owner: source.owner, repo: source.repo }
  for (const ref of refsFor('', source.ref)) {
    try {
      const files = await readGithubArchive(repo, ref)
      const entries = []
      const seen = new Set()
      for (const file of files) {
        if (!/(^|\/)SKILL\.md$/i.test(file.path)) continue
        const parts = file.path.split('/')
        if (parts.length < 2) continue
        const relative = parts.slice(1).join('/')
        if (isIgnoredRepoPath(relative)) continue
        try {
          const parsed = parseSkillMarkdown(file.data.toString('utf8'))
          if (seen.has(parsed.name)) continue
          seen.add(parsed.name)
          entries.push({
            name: parsed.name,
            title: parsed.title || parsed.name,
            description: parsed.description,
            version: parsed.version,
            author: parsed.author,
            category: parsed.category,
            tags: parsed.tags,
            _file: { repo, path: relative, refs: [ref] },
          })
        } catch { /* skip invalid SKILL.md */ }
        if (entries.length >= 60) break
      }
      if (!entries.length) throw new Error('仓库中没有找到可用的 SKILL.md')
      entries.sort((a, b) => a.name.localeCompare(b.name))
      return {
        title: source.display,
        description: '',
        skills: entries,
        skipped: 0,
        fetchedAt: new Date().toISOString(),
        url: source.url,
        auto: true,
      }
    } catch (err) {
      lastError = err
    }
  }
  throw lastError || new Error('无法自动发现技能')
}

export function indexUrlsForEntry(entry) {
  const file = entry._file
  if (file.urls) return file.urls
  return file.refs.map((ref) => rawRepoUrl(file.repo, ref, file.path))
}

export function publicSource(source) {
  return {
    id: source.id,
    kind: source.kind,
    url: source.url,
    display: source.display,
    title: source.title || source.display,
    description: source.description || '',
    error: source.error || '',
    path: source.path || '',
    ref: source.ref || '',
    createdAt: source.createdAt || '',
    configured: source.configured === true,
  }
}

export function publicDiscoverSkill(entry, installed) {
  return {
    name: entry.name,
    title: entry.title,
    description: entry.description,
    version: entry.version || '',
    author: entry.author || '',
    category: entry.category || '',
    tags: entry.tags || [],
    installed: Boolean(installed),
  }
}
