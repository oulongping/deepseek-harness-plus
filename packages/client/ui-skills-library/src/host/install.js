import { parseSkillMarkdown } from './frontmatter.js'
import { isZip, unzip } from './zip.js'
import { fetchText } from './net.js'
import { indexUrlsForEntry, readGithubArchive } from './discover.js'

const MAX_FILES = 500
const MAX_TOTAL_BYTES = 24 * 1024 * 1024

function sanitizeRelPath(value) {
  const raw = String(value || '').replace(/\\/g, '/').replace(/^\.\//, '')
  if (!raw || raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) throw new Error('文件名无效：必须是相对路径')
  const segs = raw.split('/').filter((part) => part !== '' && part !== '.')
  if (!segs.length || segs.some((part) => part === '..' || part.includes('\0'))) throw new Error('文件名无效：不能包含 ..')
  if (raw.length > 400) throw new Error('文件名过长')
  return segs.join('/')
}

function encodePath(value) {
  return String(value).split('/').filter(Boolean).map(encodeURIComponent).join('/')
}

function isJunk(path) {
  return path.split('/').some((part) => part === '__MACOSX' || part === '.DS_Store' || part === 'Thumbs.db' || part.startsWith('._'))
}

/**
 * Turn uploaded files (or one .zip) into a normalized skill package with a
 * root-level SKILL.md.
 *
 * @param {{ path: string, data: string }[]} rawFiles base64-encoded files
 * @returns {{ files: { path: string, data: Buffer }[] }}
 */
export function prepareUploadFiles(rawFiles) {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) throw new Error('没有收到文件')
  if (rawFiles.length > MAX_FILES) throw new Error(`文件数量过多（上限 ${MAX_FILES} 个）`)

  let files = rawFiles.map((file) => {
    if (!file || typeof file.path !== 'string' || typeof file.data !== 'string') throw new Error('文件内容无效')
    return { path: sanitizeRelPath(file.path), data: Buffer.from(file.data, 'base64') }
  })

  if (files.length === 1 && (isZip(files[0].data) || /\.zip$/i.test(files[0].path))) {
    files = unzip(files[0].data).map((file) => ({ path: sanitizeRelPath(file.path), data: file.data }))
  }

  files = files.filter((file) => !isJunk(file.path))
  if (!files.length) throw new Error('技能包内没有可用文件')

  // A single Markdown file is a flat skill file; install it as SKILL.md.
  let candidates = files.filter((file) => file.path === 'SKILL.md' || file.path.endsWith('/SKILL.md'))
  if (!candidates.length) {
    const markdown = files.filter((file) => /\.md$/i.test(file.path))
    if (markdown.length !== 1) {
      throw new Error(markdown.length > 1
        ? '技能包内包含多个 .md 文件，但没有 SKILL.md'
        : '技能包内没有找到 SKILL.md')
    }
    const only = markdown[0]
    const slash = only.path.lastIndexOf('/')
    const dir = slash >= 0 ? only.path.slice(0, slash) : ''
    const renamed = { path: (dir ? dir + '/' : '') + 'SKILL.md', data: only.data }
    files = files.map((file) => (file === only ? renamed : file))
    candidates = [renamed]
  }

  const depth = (filePath) => filePath.split('/').length
  const minDepth = Math.min(...candidates.map((file) => depth(file.path)))
  const shallow = candidates.filter((file) => depth(file.path) === minDepth)
  if (shallow.length > 1) throw new Error('一次只能安装一个技能：技能包内包含多个 SKILL.md')
  const skillPath = shallow[0].path
  const rootDir = skillPath === 'SKILL.md' ? '' : skillPath.slice(0, -'SKILL.md'.length).replace(/\/$/, '')
  if (rootDir) {
    const prefix = rootDir + '/'
    files = files
      .filter((file) => file.path.startsWith(prefix))
      .map((file) => ({ path: file.path.slice(prefix.length), data: file.data }))
  }

  const seen = new Set()
  let total = 0
  for (const file of files) {
    if (seen.has(file.path)) throw new Error(`技能包内存在重复文件：${file.path}`)
    seen.add(file.path)
    total += file.data.length
    if (total > MAX_TOTAL_BYTES) throw new Error('技能包超过 24 MB 上限')
  }
  if (!seen.has('SKILL.md')) throw new Error('技能包内没有找到 SKILL.md')
  if (files.length > MAX_FILES) throw new Error(`技能包内文件过多（上限 ${MAX_FILES} 个）`)

  return { files }
}

export function buildSkillEntry(parsed, options = {}) {
  const fallback = options.fallback || {}
  const tags = []
  for (const tag of [...(parsed.tags || []), ...(Array.isArray(fallback.tags) ? fallback.tags : [])]) {
    if (tag && !tags.includes(String(tag))) tags.push(String(tag))
  }
  return {
    name: parsed.name,
    title: parsed.title || (fallback.title ? String(fallback.title) : '') || parsed.name,
    description: parsed.description,
    whenToUse: parsed.whenToUse || '',
    version: parsed.version || (fallback.version ? String(fallback.version) : ''),
    author: parsed.author || (fallback.author ? String(fallback.author) : ''),
    category: parsed.category || (fallback.category ? String(fallback.category) : ''),
    tags: tags.slice(0, 20),
    invocation: parsed.invocation,
    enabled: true,
    sourceKind: options.sourceKind || 'upload',
    sourceLabel: options.sourceLabel || '',
    sourceUrl: options.sourceUrl || '',
  }
}

export function installFromUpload(store, rawFiles) {
  const prepared = prepareUploadFiles(rawFiles)
  const skill = prepared.files.find((file) => file.path === 'SKILL.md')
  const parsed = parseSkillMarkdown(skill.data.toString('utf8'))
  const entry = buildSkillEntry(parsed, { sourceKind: 'upload' })
  return store.addSkill(entry, prepared.files)
}

/**
 * Candidate raw file URLs for a skill link. Supports direct http(s) links and
 * GitHub/GitLab file, directory and repository pages.
 */
export function linkSkillUrls(rawUrl) {
  const raw = String(rawUrl || '').trim()
  if (!raw) throw new Error('请填写技能链接')
  let url
  try { url = new URL(raw) } catch { throw new Error('链接格式不正确') }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('只支持 http(s) 链接')
  if (url.username || url.password) throw new Error('链接不能包含用户名或密码')
  url.hash = ''
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const segs = url.pathname.split('/').filter(Boolean)

  if (host === 'github.com' && segs.length >= 2) {
    const owner = segs[0]
    const repo = segs[1].replace(/\.git$/i, '')
    if (segs.length === 2) {
      return ['main', 'master'].map((ref) => `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/SKILL.md`)
    }
    if (segs[2] === 'blob' && segs.length >= 5) {
      const ref = segs[3]
      const filePath = segs.slice(4).join('/')
      return [`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${encodePath(filePath)}`]
    }
    if (segs[2] === 'tree' && segs.length >= 4) {
      const ref = segs[3]
      const rest = segs.slice(4).join('/')
      const filePath = rest ? (/\.md$/i.test(rest) ? rest : `${rest}/SKILL.md`) : 'SKILL.md'
      return [`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${encodePath(filePath)}`]
    }
  }

  if (host === 'raw.githubusercontent.com') return [url.href]

  if (host === 'gitlab.com' && segs.length >= 2) {
    const owner = segs[0]
    const repo = segs[1].replace(/\.git$/i, '')
    if (segs.length === 2) {
      return ['main', 'master'].map((ref) => `https://gitlab.com/${owner}/${repo}/-/raw/${ref}/SKILL.md`)
    }
    const dash = segs.indexOf('-')
    if (dash >= 0 && (segs[dash + 1] === 'blob' || segs[dash + 1] === 'tree') && segs.length >= dash + 4) {
      const kind = segs[dash + 1]
      const ref = segs[dash + 2]
      let rest = segs.slice(dash + 3).join('/')
      if (kind === 'tree') rest = rest ? (/\.md$/i.test(rest) ? rest : `${rest}/SKILL.md`) : 'SKILL.md'
      return [`https://gitlab.com/${owner}/${repo}/-/raw/${encodeURIComponent(ref)}/${encodePath(rest)}`]
    }
  }

  return [url.href]
}

function linkLabel(rawUrl) {
  try {
    const url = new URL(rawUrl)
    return (url.hostname.replace(/^www\./, '') + url.pathname).slice(0, 120)
  } catch {
    return rawUrl
  }
}

export async function installFromLink(store, rawUrl) {
  const urls = linkSkillUrls(rawUrl)
  let lastError = null
  for (const url of urls) {
    try {
      const text = await fetchText(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 })
      const parsed = parseSkillMarkdown(text)
      if (store.getSkill(parsed.name)) throw new Error(`已安装同名技能：${parsed.name}，请先移除后再上传新版本`)
      const entry = buildSkillEntry(parsed, {
        sourceKind: 'link',
        sourceLabel: linkLabel(rawUrl),
        sourceUrl: rawUrl,
      })
      return store.addSkill(entry, [{ path: 'SKILL.md', data: Buffer.from(text, 'utf8') }])
    } catch (err) {
      lastError = err
      if (err && /已安装同名技能/.test(err.message)) throw err
    }
  }
  throw new Error(`无法从链接安装技能：${lastError && lastError.message ? lastError.message : '未知错误'}`)
}

function stripArchiveRoot(files) {
  const firsts = new Set(files.map((file) => file.path.replace(/\\/g, '/').split('/')[0]))
  if (firsts.size !== 1) return files
  const stripped = []
  for (const file of files) {
    const parts = file.path.replace(/\\/g, '/').split('/')
    parts.shift()
    const path = parts.join('/')
    if (path) stripped.push({ path, data: file.data })
  }
  return stripped
}

function shouldSkipArchivePath(path) {
  return path.split('/').some((part) => part === 'node_modules' || part === '.git' || part === '__MACOSX' ||
    part === '.DS_Store' || part === 'Thumbs.db' || part.startsWith('._'))
}

function selectArchiveSkillFiles(files, skillPath) {
  const wanted = String(skillPath || '').replace(/^\/+/, '')
  if (!wanted) return null
  const normalized = stripArchiveRoot(files)
  const skillFile = normalized.find((file) => file.path === wanted)
  if (!skillFile) return null
  const slash = wanted.lastIndexOf('/')
  const prefix = slash >= 0 ? wanted.slice(0, slash + 1) : ''
  const selected = []
  for (const file of normalized) {
    if (!file.path.startsWith(prefix)) continue
    const relative = file.path.slice(prefix.length)
    if (!relative || shouldSkipArchivePath(relative)) continue
    selected.push({ path: relative, data: file.data })
  }
  return selected.some((file) => file.path === 'SKILL.md') ? selected : null
}

async function installFromArchive(store, source, entry, fallback) {
  const fileInfo = entry._file
  const repo = fileInfo && fileInfo.repo
  if (!repo || repo.provider !== 'github') return null
  for (const ref of fileInfo.refs || []) {
    let selected
    try {
      const archiveFiles = await readGithubArchive(repo, ref)
      selected = selectArchiveSkillFiles(archiveFiles, fileInfo.path)
    } catch {
      continue
    }
    if (!selected) continue
    const skillFile = selected.find((file) => file.path === 'SKILL.md')
    const parsed = parseSkillMarkdown(skillFile.data.toString('utf8'))
    if (parsed.name !== entry.name) continue
    if (store.getSkill(parsed.name)) throw new Error(`已安装同名技能：${parsed.name}，请先移除后再上传新版本`)
    try {
      const record = buildSkillEntry(parsed, {
        sourceKind: 'discover',
        sourceLabel: source.title || source.display,
        sourceUrl: source.url,
        fallback,
      })
      return store.addSkill(record, selected)
    } catch (err) {
      if (err && /已安装同名技能/.test(err.message)) throw err
      /* fall back to the SKILL.md-only path below */
    }
  }
  return null
}

export async function installFromSourceEntry(store, source, entry) {
  if (!entry) throw new Error('索引中没有找到这个技能')
  const fallback = {
    title: entry.title,
    version: entry.version,
    author: entry.author,
    category: entry.category,
    tags: entry.tags,
  }
  const fromArchive = await installFromArchive(store, source, entry, fallback)
  if (fromArchive) return fromArchive
  const urls = indexUrlsForEntry(entry)
  let lastError = null
  for (const url of urls) {
    try {
      const text = await fetchText(url, { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 })
      const parsed = parseSkillMarkdown(text)
      if (parsed.name !== entry.name) {
        throw new Error(`SKILL.md 中的名称 "${parsed.name}" 与索引中的 "${entry.name}" 不一致`)
      }
      if (store.getSkill(parsed.name)) throw new Error(`已安装同名技能：${parsed.name}，请先移除后再上传新版本`)
      const record = buildSkillEntry(parsed, {
        sourceKind: 'discover',
        sourceLabel: source.title || source.display,
        sourceUrl: source.url,
        fallback,
      })
      return store.addSkill(record, [{ path: 'SKILL.md', data: Buffer.from(text, 'utf8') }])
    } catch (err) {
      lastError = err
      if (err && /已安装同名技能|不一致/.test(err.message)) throw err
    }
  }
  throw new Error(`无法安装技能 "${entry.name}"：${lastError && lastError.message ? lastError.message : '未知错误'}`)
}
