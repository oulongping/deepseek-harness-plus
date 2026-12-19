import fs from 'node:fs'
import path from 'node:path'
import { parseSkillMarkdown } from './frontmatter.js'

export const PROVIDER_NAME = 'skills-library'
/** Between user-dsh (400) and user-agents (500): an explicitly installed skill still yields to project skills. */
const PROVIDER_RANK = 450

/**
 * Create the ctx.skills provider that exposes enabled library entries.
 * @param {import('./store.js').SkillStore} store
 */
export function createSkillProvider(store) {
  return {
    name: PROVIDER_NAME,

    async list() {
      const candidates = []
      for (const record of store.state.skills) {
        if (!record.enabled) continue
        const file = store.skillFile(record.name)
        const dir = path.dirname(file)
        candidates.push({
          name: record.name,
          description: record.description,
          ...(record.whenToUse ? { whenToUse: record.whenToUse } : {}),
          invocation: record.invocation || { modelInvocable: true, userInvocable: true },
          source: 'custom',
          provider: PROVIDER_NAME,
          path: file,
          resourceBase: { kind: 'directory', path: dir },
          rank: PROVIDER_RANK,
          locator: { name: record.name },
        })
      }
      return candidates
    },

    async get(candidate) {
      const name = candidate && candidate.locator && candidate.locator.name
      const record = store.getSkill(name)
      if (!record || !record.enabled) return undefined
      try {
        const raw = await fs.promises.readFile(store.skillFile(record.name), 'utf8')
        const parsed = parseSkillMarkdown(raw)
        if (parsed.name !== record.name) return undefined
        return {
          name: parsed.name,
          description: parsed.description,
          ...(parsed.whenToUse ? { whenToUse: parsed.whenToUse } : {}),
          invocation: parsed.invocation,
          source: 'custom',
          provider: PROVIDER_NAME,
          path: store.skillFile(record.name),
          resourceBase: { kind: 'directory', path: path.dirname(store.skillFile(record.name)) },
          content: parsed.body,
          ...(parsed.metadata && Object.keys(parsed.metadata).length > 0 ? { metadata: parsed.metadata } : {}),
        }
      } catch {
        return undefined
      }
    },
  }
}
