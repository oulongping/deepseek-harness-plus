/** Persisted metadata for one installed skill. */
export interface SkillRecord {
  /** Skill invocation name. */
  name: string
  /** Display title shown in the library list. */
  title: string
  /** One-line description used in the skill catalog. */
  description: string
  /** Optional guidance for when the skill applies. */
  whenToUse: string
  /** Skill package version. */
  version: string
  /** Optional author name. */
  author: string
  /** Optional category label. */
  category: string
  /** Search tags attached to the skill. */
  tags: string[]
  /** Model and user invocation flags. */
  invocation: { modelInvocable: boolean; userInvocable: boolean }
  /** Whether the skill is enabled in the catalog. */
  enabled: boolean
  /** Installation source kind. */
  sourceKind: string
  /** Human-readable installation source label. */
  sourceLabel: string
  /** Installation source URL. */
  sourceUrl: string
  /** ISO timestamp of the first installation. */
  installedAt: string
  /** ISO timestamp of the latest update. */
  updatedAt: string
}

/** File entry read from one installed skill directory. */
export interface SkillFile {
  /** Path relative to the skill directory. */
  path: string
  /** File size in bytes. */
  size: number
}

/** Skill record with its listed files for UI views. */
export interface SkillView extends SkillRecord {
  /** Files currently present in the skill directory. */
  files: SkillFile[]
}

/** Installed skill record prepared for storage. */
export interface SkillInput extends Partial<Omit<SkillRecord, 'name'>> {
  /** Skill invocation name. */
  name: string
}

/** Storage for installed skills and discovery sources under one data directory. */
export class SkillStore {
  /**
   * @param dataDir - directory holding state.json, skills, and temporary staging files.
   */
  constructor(dataDir: string)
  /** Root data directory. */
  dataDir: string
  /** Directory holding one folder per installed skill. */
  skillsDir: string
  /** Temporary staging directory. */
  tmpDir: string
  /** Path of the persisted state file. */
  stateFile: string
  /** In-memory skills and discovery sources. */
  state: { skills: SkillRecord[]; sources: Record<string, unknown>[] }
  /** Optional callback fired after state changes. */
  onChange: (() => void) | null
  /** Create the skills and temporary directories when missing. */
  ensureDirs(): void
  /** Load skills and sources from the state file. */
  load(): void
  /** Atomically persist the state file. */
  persist(): void
  /** Notify the change callback when present. */
  emitChange(): void
  /**
   * Resolve the installed skill directory.
   * @param name - skill name.
   * @returns absolute directory of the installed skill.
   */
  skillDir(name: string): string
  /**
   * Resolve the installed skill's SKILL.md path.
   * @param name - skill name.
   * @returns absolute path of the skill's SKILL.md.
   */
  skillFile(name: string): string
  /**
   * Look up an installed skill record.
   * @param name - skill name.
   * @returns the installed record, or undefined when absent.
   */
  getSkill(name: string): SkillRecord | undefined
  /**
   * List files under an installed skill directory.
   * @param name - skill name.
   * @returns listed files under the skill directory.
   */
  filesOf(name: string): SkillFile[]
  /**
   * List all installed skills with their current files.
   * @returns all installed skills with their current file listings.
   */
  skillsView(): SkillView[]
  /**
   * Install a skill package into the store.
   * @param entry - parsed skill metadata.
   * @param files - files to write into the skill directory.
   * @returns the stored skill record.
   */
  addSkill(entry: SkillInput, files: { path: string; data: Buffer }[]): SkillRecord
  /**
   * Remove one installed skill and its directory.
   * @param name - skill name.
   * @returns whether an installed skill was removed.
   */
  removeSkill(name: string): boolean
  /**
   * Enable or disable an installed skill.
   * @param name - skill name.
   * @param enabled - desired enabled state.
   * @returns the updated record, or undefined when absent.
   */
  setSkillEnabled(name: string, enabled: boolean): SkillRecord | undefined
  /**
   * Add one discovery source.
   * @param source - discovery source record.
   * @returns the added source.
   */
  addSource(source: Record<string, unknown>): Record<string, unknown>
  /**
   * Look up one discovery source.
   * @param id - discovery source id.
   * @returns the source, or undefined when absent.
   */
  findSource(id: string): Record<string, unknown> | undefined
  /**
   * Remove one discovery source.
   * @param id - discovery source id.
   * @returns whether a source was removed.
   */
  removeSource(id: string): boolean
  /**
   * Update one discovery source.
   * @param id - discovery source id.
   * @param patch - fields to assign.
   * @returns the updated source, or undefined when absent.
   */
  updateSource(id: string, patch: Record<string, unknown>): Record<string, unknown> | undefined
}

/**
 * Resolve the default skills library data directory under DSH_HOME.
 * @returns the default skills library data directory.
 */
export function defaultDataDir(): string

/**
 * Combine one skill record with its file listing.
 * @param record - stored skill metadata.
 * @param files - listed files under the skill directory.
 * @returns the skill view shown in the UI.
 */
export function publicSkillRecord(record: SkillRecord, files: SkillFile[]): SkillView
