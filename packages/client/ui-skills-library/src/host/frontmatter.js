/**
 * SKILL.md parsing for the skills library.
 *
 * The installed filesystem provider uses the full `yaml` package; this bundle
 * ships without dependencies, so it carries a small YAML subset parser that
 * covers the frontmatter shapes real SKILL.md files use: `key: value`,
 * quoted strings, inline lists, booleans, `|` / `>` block scalars and nested
 * mappings such as `metadata`.
 */

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isSkillName(name) {
  return typeof name === 'string' && NAME_RE.test(name)
}

function stripBom(raw) {
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
}

function findClosingLine(text, start) {
  let pos = start
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos)
    const end = nl < 0 ? text.length : nl
    const line = text.slice(pos, end).replace(/\r$/, '')
    if (line === '---') return { start: pos, bodyStart: nl < 0 ? text.length : nl + 1 }
    if (nl < 0) break
    pos = nl + 1
  }
  return undefined
}

function findColon(line) {
  let quote = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === quote) {
        if (quote === "'" && line[i + 1] === "'") { i++; continue }
        quote = null
      } else if (quote === '"' && ch === '\\') {
        i++
      }
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === ':') return i
  }
  return -1
}

function unquote(value) {
  const v = value.trim()
  if (v.length >= 2 && v[0] === '"' && v[v.length - 1] === '"') {
    try {
      const parsed = JSON.parse(v)
      return typeof parsed === 'string' ? parsed : v.slice(1, -1)
    } catch {
      return v.slice(1, -1).replace(/\\(["\\/])/g, '$1').replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    }
  }
  if (v.length >= 2 && v[0] === "'" && v[v.length - 1] === "'") {
    return v.slice(1, -1).replace(/''/g, "'")
  }
  return v
}

function stripComment(value) {
  let quote = null
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (quote) {
      if (ch === quote) {
        if (quote === "'" && value[i + 1] === "'") { i++; continue }
        quote = null
      } else if (quote === '"' && ch === '\\') {
        i++
      }
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
      return value.slice(0, i).trimEnd()
    }
  }
  return value
}

function splitInlineList(body) {
  const out = []
  let current = ''
  let quote = null
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (quote) {
      current += ch
      if (ch === quote) {
        if (quote === "'" && body[i + 1] === "'") { current += body[++i]; continue }
        quote = null
      } else if (quote === '"' && ch === '\\' && i + 1 < body.length) {
        current += body[++i]
      }
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue }
    if (ch === ',') { out.push(current.trim()); current = ''; continue }
    current += ch
  }
  if (current.trim()) out.push(current.trim())
  return out.map(unquote).filter((item) => item !== '')
}

function parseScalar(raw) {
  const v = raw.trim()
  if (v === '') return ''
  if (v.startsWith('[') && v.endsWith(']')) return splitInlineList(v.slice(1, -1))
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return unquote(v)
  if (/^(true|True|TRUE)$/.test(v)) return true
  if (/^(false|False|FALSE)$/.test(v)) return false
  if (/^(null|Null|NULL|~)$/.test(v)) return null
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v)
  return v
}

function parseYamlSubset(source) {
  const result = {}
  const lines = source.split('\n')
  const stack = [{ indent: -1, obj: result }]
  let i = 0

  while (i < lines.length) {
    const rawLine = lines[i]
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) { i++; continue }

    const indent = rawLine.match(/^[ \t]*/)[0].length
    const content = rawLine.slice(indent)
    if (content.startsWith('- ')) { i++; continue }

    const colon = findColon(content)
    if (colon < 0) { i++; continue }

    const key = unquote(content.slice(0, colon).trim())
    let rest = content.slice(colon + 1).trim()
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') { i++; continue }

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop()
    const parent = stack[stack.length - 1].obj

    if (rest === '' || rest.startsWith('#')) {
      const child = {}
      parent[key] = child
      stack.push({ indent, obj: child })
      i++
      continue
    }

    if (rest[0] === '|' || rest[0] === '>') {
      const style = rest[0]
      const marker = rest.slice(1).trim()
      const chomp = marker === '-' ? 'strip' : marker === '+' ? 'keep' : 'clip'
      i++
      const block = []
      let blockIndent = null
      while (i < lines.length) {
        const line = lines[i]
        if (!line.trim()) { block.push(''); i++; continue }
        const ind = line.match(/^[ \t]*/)[0].length
        if (ind <= indent) break
        if (blockIndent === null) blockIndent = ind
        block.push(line.slice(Math.min(blockIndent, ind)))
        i++
      }
      while (block.length && block[block.length - 1] === '') block.pop()
      let value
      if (style === '|') {
        value = block.join('\n')
      } else {
        value = ''
        for (const line of block) {
          if (line === '') value += '\n'
          else value += (value && !value.endsWith('\n') ? ' ' : '') + line
        }
      }
      if (chomp !== 'strip' && value.length > 0) value += '\n'
      parent[key] = value
      continue
    }

    parent[key] = parseScalar(stripComment(rest))
    i++
  }

  return result
}

function stringValue(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function boolField(data, key) {
  if (!Object.prototype.hasOwnProperty.call(data, key)) return undefined
  const value = data[key]
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1') return true
  if (value === 0 || value === '0') return false
  if (typeof value === 'string') {
    const lower = value.toLowerCase()
    if (lower === 'true' || lower === 'yes' || lower === 'on') return true
    if (lower === 'false' || lower === 'no' || lower === 'off') return false
  }
  throw new Error(`frontmatter 字段 "${key}" 必须是布尔值`)
}

function stringList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }
  return []
}

/**
 * Parse a SKILL.md document.
 *
 * @param {string} raw full file text
 * @returns {{
 *   name: string, description: string, title: string, version: string, author: string,
 *   category: string, tags: string[], whenToUse: string, invocation: { modelInvocable: boolean, userInvocable: boolean },
 *   metadata: Record<string, unknown>, body: string
 * }}
 */
export function parseSkillMarkdown(raw) {
  if (typeof raw !== 'string') throw new Error('技能文件必须是文本')
  const text = stripBom(raw).replace(/\r\n?/g, '\n')
  const firstNl = text.indexOf('\n')
  if (firstNl < 0 || text.slice(0, firstNl) !== '---') {
    throw new Error('技能文件缺少 YAML frontmatter：文件需要以 --- 开头，并包含 name 与 description')
  }
  const closing = findClosingLine(text, firstNl + 1)
  if (!closing) throw new Error('技能文件的 YAML frontmatter 没有结束标记 ---')

  const data = parseYamlSubset(text.slice(firstNl + 1, closing.start))
  const name = stringValue(data.name)
  const description = stringValue(data.description)
  if (!name || !description) throw new Error('SKILL.md 的 frontmatter 需要 name 和 description 两个字段')
  if (!isSkillName(name)) throw new Error(`技能名称 "${name}" 不合法：只能使用小写字母、数字和连字符（例如 meeting-notes）`)

  const disableModel = boolField(data, 'disable-model-invocation')
  const userInvocable = boolField(data, 'user-invocable')
  const metadata = data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
    ? data.metadata
    : {}

  return {
    name,
    description,
    title: stringValue(data.title) || stringValue(metadata.title),
    version: stringValue(data.version) || stringValue(metadata.version),
    author: stringValue(data.author) || stringValue(metadata.author),
    category: stringValue(data.category) || stringValue(metadata.category),
    tags: stringList(data.tags !== undefined ? data.tags : metadata.tags),
    whenToUse: stringValue(data.whenToUse) || stringValue(metadata.whenToUse),
    invocation: {
      modelInvocable: disableModel !== true,
      userInvocable: userInvocable !== false,
    },
    metadata,
    body: text.slice(closing.bodyStart).trim(),
  }
}
