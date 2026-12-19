import type { SkillInput, SkillRecord, SkillStore } from './store.js'

/** Parsed SKILL.md metadata. */
export interface ParsedSkill {
  /** Skill invocation name. */
  name: string
  /** Skill description. */
  description: string
  /** Optional usage guidance. */
  whenToUse?: string
  /** Optional package version. */
  version?: string
  /** Optional author name. */
  author?: string
  /** Optional category label. */
  category?: string
  /** Optional tags. */
  tags?: string[]
  /** Invocation permissions. */
  invocation?: { modelInvocable: boolean; userInvocable: boolean }
}

/** Parsed frontmatter metadata for a discovered skill entry. */
export type DiscoveredSkillEntry = Record<string, unknown>

/**
 * Turn uploaded files (or one .zip) into a normalized skill package with a root-level SKILL.md.
 * @param rawFiles - base64-encoded files from the upload request.
 * @returns normalized files ready for storage.
 */
export function prepareUploadFiles(rawFiles: { path: string; data: string }[]): {
  files: { path: string; data: Buffer }[]
}

/**
 * Build the stored skill entry from parsed SKILL.md metadata and source details.
 * @param parsed - parsed SKILL.md fields.
 * @param options - source kind, label, and URL.
 * @returns the skill input stored in the library.
 */
export function buildSkillEntry(
  parsed: ParsedSkill,
  options?: { sourceKind?: string; sourceLabel?: string; sourceUrl?: string },
): SkillInput

/**
 * Install a skill from uploaded base64 files or a zip archive.
 * @param store - installed skills store.
 * @param rawFiles - base64-encoded files from the upload request.
 * @returns the installed skill record.
 */
export function installFromUpload(store: SkillStore, rawFiles: { path: string; data: string }[]): SkillRecord

/**
 * Resolve candidate raw file URLs for a skill link.
 * @param rawUrl - direct file link or GitHub/GitLab file, directory, or repository URL.
 * @returns candidate raw file URLs in priority order.
 */
export function linkSkillUrls(rawUrl: string): string[]

/**
 * Install a skill from a link.
 * @param store - installed skills store.
 * @param rawUrl - direct file link or GitHub/GitLab page URL.
 * @returns the installed skill record.
 */
export function installFromLink(store: SkillStore, rawUrl: string): Promise<SkillRecord>

/**
 * Install a skill from one discovered index entry.
 * @param store - installed skills store.
 * @param source - discovery source the entry came from.
 * @param entry - index entry describing the skill.
 * @returns the installed skill record.
 */
export function installFromSourceEntry(
  store: SkillStore,
  source: Record<string, unknown>,
  entry: DiscoveredSkillEntry,
): Promise<SkillRecord>
