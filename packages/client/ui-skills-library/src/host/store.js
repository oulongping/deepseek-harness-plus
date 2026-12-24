import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { isSkillName } from './frontmatter.js'

const MAX_FILES = 500
const MAX_FILE_BYTES = 12 * 1024 * 1024
const MAX_TOTAL_BYTES = 24 * 1024 * 1024

export function defaultDataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'skills-library')
}

function asString(value) {
  return typeof value === 'string' ? value : ''
}

function normalizeRecord(record) {
  const invocation = record.invocation && typeof record.invocation === 'object'
    ? record.invocation
    : {}
  return {
    name: record.name,
    title: asString(record.title) || record.name,
    description: asString(record.description),
    whenToUse: asString(record.whenToUse),
    version: asString(record.version),
    author: asString(record.author),
    category: asString(record.category),
    tags: Array.isArray(record.tags) ? record.tags.map(String).filter(Boolean).slice(0, 20) : [],
    invocation: {
      modelInvocable: invocation.modelInvocable !== false,
      userInvocable: invocation.userInvocable !== false,
    },
    enabled: record.enabled !== false,
    sourceKind: asString(record.sourceKind) || 'upload',
    sourceLabel: asString(record.sourceLabel),
    sourceUrl: asString(record.sourceUrl),
    installedAt: asString(record.installedAt),
    updatedAt: asString(record.updatedAt),
  }
}

export function publicSkillRecord(record, files) {
  const normalized = normalizeRecord(record)
  return { ...normalized, files: files || [] }
}

export class SkillStore {
  constructor(dataDir) {
    this.dataDir = dataDir
    this.skillsDir = path.join(dataDir, 'skills')
    this.tmpDir = path.join(dataDir, 'tmp')
    this.stateFile = path.join(dataDir, 'state.json')
    this.state = { skills: [], sources: [] }
    this.onChange = null
    this.load()
  }

  ensureDirs() {
    fs.mkdirSync(this.skillsDir, { recursive: true })
    fs.mkdirSync(this.tmpDir, { recursive: true })
  }

  load() {
    let parsed
    try {
      parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'))
    } catch {
      parsed = null
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const skills = Array.isArray(parsed.skills) ? parsed.skills : []
      const sources = Array.isArray(parsed.sources) ? parsed.sources : []
      this.state.skills = skills
        .filter((item) => item && isSkillName(item.name) && fs.existsSync(this.skillFile(item.name)))
        .map(normalizeRecord)
      this.state.sources = sources
        .filter((item) => item && typeof item.id === 'string' && typeof item.url === 'string')
        .map((item) => ({
          ...item,
          display: asString(item.display) || item.url,
          title: asString(item.title) || asString(item.display) || item.url,
          description: asString(item.description),
          error: asString(item.error),
          path: asString(item.path),
          ref: asString(item.ref),
          createdAt: asString(item.createdAt),
        }))
    }
  }

  persist() {
    this.ensureDirs()
    const temp = `${this.stateFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(temp, JSON.stringify(this.state, null, 2), 'utf8')
    fs.renameSync(temp, this.stateFile)
  }

  emitChange() {
    if (typeof this.onChange !== 'function') return
    try { this.onChange() } catch { /* provider invalidation is best-effort */ }
  }

  skillDir(name) {
    return path.join(this.skillsDir, name)
  }

  skillFile(name) {
    return path.join(this.skillsDir, name, 'SKILL.md')
  }

  getSkill(name) {
    return this.state.skills.find((item) => item.name === name)
  }

  filesOf(name) {
    const root = this.skillDir(name)
    const out = []
    const walk = (dir, prefix, depth) => {
      if (depth > 4 || out.length >= MAX_FILES) return
      let entries
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        if (out.length >= MAX_FILES) return
        const full = path.join(dir, entry.name)
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === '.git') continue
          walk(full, rel, depth + 1)
        } else if (entry.isFile()) {
          try {
            const stat = fs.statSync(full)
            out.push({ path: rel, size: stat.size })
          } catch { /* ignore disappearing files */ }
        }
      }
    }
    walk(root, '', 0)
    return out
  }

  skillsView() {
    return this.state.skills.map((record) => publicSkillRecord(record, this.filesOf(record.name)))
  }

  addSkill(entry, files) {
    if (!entry || !isSkillName(entry.name)) throw new Error('技能名称不合法')
    if (this.getSkill(entry.name)) throw new Error(`已安装同名技能：${entry.name}，请先移除后再上传新版本`)
    let total = 0
    if (!Array.isArray(files) || files.length === 0) throw new Error('技能包为空')
    if (files.length > MAX_FILES) throw new Error(`技能包内文件过多（上限 ${MAX_FILES} 个）`)
    for (const file of files) {
      if (!file || typeof file.path !== 'string' || !Buffer.isBuffer(file.data)) throw new Error('技能包内容无效')
      total += file.data.length
      if (file.data.length > MAX_FILE_BYTES) throw new Error(`文件过大：${file.path}`)
      if (total > MAX_TOTAL_BYTES) throw new Error('技能包超过 24 MB 上限')
    }
    if (!files.some((file) => file.path === 'SKILL.md')) throw new Error('技能包缺少 SKILL.md')

    this.ensureDirs()
    const finalDir = this.skillDir(entry.name)
    if (fs.existsSync(finalDir)) throw new Error(`已安装同名技能：${entry.name}，请先移除后再上传新版本`)
    const stage = path.join(this.tmpDir, `stage-${crypto.randomBytes(6).toString('hex')}`)
    try {
      fs.mkdirSync(stage, { recursive: true })
      for (const file of files) {
        const dest = path.resolve(stage, file.path)
        if (dest !== stage && !dest.startsWith(stage + path.sep)) throw new Error('文件路径不安全')
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, file.data)
      }
      fs.renameSync(stage, finalDir)
    } catch (err) {
      try { fs.rmSync(stage, { recursive: true, force: true }) } catch { /* ignore */ }
      throw err
    }

    const now = new Date().toISOString()
    const record = normalizeRecord({
      ...entry,
      installedAt: entry.installedAt || now,
      updatedAt: now,
    })
    this.state.skills.push(record)
    this.persist()
    this.emitChange()
    return record
  }

  updateSkill(name, entry, content) {
    const record = this.getSkill(name)
    if (!record) return undefined
    const file = this.skillFile(name)
    const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(temp, content, 'utf8')
    fs.renameSync(temp, file)
    const updated = normalizeRecord({
      ...record,
      ...entry,
      name: record.name,
      enabled: record.enabled,
      sourceKind: record.sourceKind,
      sourceLabel: record.sourceLabel,
      sourceUrl: record.sourceUrl,
      installedAt: record.installedAt,
      updatedAt: new Date().toISOString(),
    })
    const index = this.state.skills.findIndex((item) => item.name === name)
    this.state.skills[index] = updated
    this.persist()
    this.emitChange()
    return updated
  }

  removeSkill(name) {
    const index = this.state.skills.findIndex((item) => item.name === name)
    if (index < 0) return false
    this.state.skills.splice(index, 1)
    try { fs.rmSync(this.skillDir(name), { recursive: true, force: true }) } catch { /* ignore */ }
    this.persist()
    this.emitChange()
    return true
  }

  setSkillEnabled(name, enabled) {
    const record = this.getSkill(name)
    if (!record) return undefined
    record.enabled = Boolean(enabled)
    record.updatedAt = new Date().toISOString()
    this.persist()
    this.emitChange()
    return record
  }

  addSource(source) {
    this.state.sources.push(source)
    this.persist()
    return source
  }

  findSource(id) {
    return this.state.sources.find((item) => item.id === id)
  }

  removeSource(id) {
    const index = this.state.sources.findIndex((item) => item.id === id)
    if (index < 0) return false
    this.state.sources.splice(index, 1)
    this.persist()
    return true
  }

  updateSource(id, patch) {
    const source = this.findSource(id)
    if (!source) return undefined
    Object.assign(source, patch)
    this.persist()
    return source
  }
}
