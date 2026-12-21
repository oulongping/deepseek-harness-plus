import type { SkillRecord, SkillStore } from './store.js'

/** Signed-in enterprise session source used for market requests. */
export interface EnterpriseSessions {
  /** OIDC issuer origin. */
  issuer?: string
  /** Current signed-in session, when available. */
  latest?: () => { accessToken?: string } | undefined
}

/** Enterprise-market request options. */
export interface SubmissionOptions {
  /** Signed-in session source; absent when the user is signed out. */
  sessions: EnterpriseSessions | undefined
  /** Fetch implementation used for market requests. */
  fetchImpl?: (url: URL, init?: RequestInit) => Promise<Response>
}

/** One packed skill plugin bundle ready for upload. */
export interface PackedSkillBundle {
  /** npm package name assigned to the skill bundle. */
  packageName: string
  /** Package version sent to the market. */
  version: string
  /** Gzipped package tarball bytes. */
  content: Buffer
  /** Suggested upload filename. */
  filename: string
  /** Markdown detail shown on the market page. */
  detail: string
}

/** Submission receipt returned by the enterprise market. */
export interface SkillSubmissionReceipt {
  /** Submission id. */
  id: string
  /** Submitted package name. */
  name: string
  /** Submitted package version. */
  version: string
  /** Review status. */
  status: string
}

/** One enterprise-market submission row for the signed-in account. */
export interface SkillSubmissionRow {
  /** Submission id. */
  id: string
  /** Submitted package name. */
  name: string
  /** Submitted package version. */
  version: string
  /** Optional display title. */
  title?: string
  /** Review status. */
  status: string
}

/**
 * Package name assigned to a submitted skill in the enterprise catalog.
 * @param name - skill name.
 * @returns npm package name of the form @skills/<name>.
 */
export function skillPackageName(name: string): string

/**
 * Plugin-style install reports for every skill currently installed in the library.
 * @param store - installed skills store.
 * @returns package names and versions reported with the device heartbeat.
 */
export function installedSkillReports(store: SkillStore): { name: string; version: string }[]

/**
 * Version sent to the management console; a missing or non-semver version falls back to 1.0.0.
 * @param value - recorded skill version.
 * @returns a valid semver package version.
 */
export function submissionVersion(value: string): string

/**
 * Pack one installed skill as a DSH plugin bundle tarball.
 * @param store - installed skills store.
 * @param record - installed skill record.
 * @returns the tarball and package metadata.
 */
export function packSkillBundle(store: SkillStore, record: SkillRecord): PackedSkillBundle

/**
 * Submit one installed skill to the deployment's enterprise market.
 * @param store - installed skills store.
 * @param name - skill name.
 * @param options - signed-in session source and fetch implementation.
 * @returns the submission receipt.
 */
export function submitSkill(store: SkillStore, name: string, options: SubmissionOptions): Promise<SkillSubmissionReceipt>

/**
 * Read enterprise-market skill submissions for the signed-in account.
 * @param store - installed skills store.
 * @param name - skill name; omit to list every submitted skill package.
 * @param options - signed-in session source and fetch implementation.
 * @returns availability, sign-in state, and matching submission rows.
 */
export function listSkillSubmissions(
  store: SkillStore,
  name: string | undefined,
  options: SubmissionOptions,
): Promise<{ available: boolean; signedIn: boolean; rows: SkillSubmissionRow[] }>

/** Package name assigned to a submitted expert in the enterprise catalog. */
export function expertPackageName(id: string): string
/** Package name assigned to a submitted MCP server in the enterprise catalog. */
export function mcpPackageName(name: string): string
/** Install reports for installed experts. */
export function installedExpertReports(
  expertStore: { list(): ReadonlyArray<{ id: string; version?: string }> },
): { name: string; version: string }[]
/** Install reports for the profile's configured MCP servers. */
export function installedMcpReports(ctx: { get?(name: string): unknown }): { name: string; version: string }[]
/** Pack one installed expert as an `@experts/<id>` plugin bundle. */
export function packExpertBundle(
  expertStore: { find(id: string): unknown },
  skillStore: SkillStore | undefined,
  id: string,
  options?: Record<string, unknown>,
): PackedSkillBundle & { type: string }
/** Pack one MCP server config as an `@mcp/<name>` configuration-only bundle. */
export function packMcpBundle(
  name: string,
  raw: Record<string, unknown>,
): PackedSkillBundle & { type: string; title: string; description: string }
/** Submit one installed expert to the enterprise market. */
export function submitExpert(
  expertStore: { find(id: string): unknown },
  id: string,
  options: SubmissionOptions & Record<string, unknown>,
): Promise<SkillSubmissionReceipt>
/** Submit one profile MCP server to the enterprise market. */
export function submitMcp(ctx: { get?(name: string): unknown }, name: string, options: SubmissionOptions): Promise<SkillSubmissionReceipt>
/** List expert submissions for the signed-in account. */
export function listExpertSubmissions(
  id: string | undefined,
  options: SubmissionOptions,
): Promise<{ available: boolean; signedIn: boolean; rows: SkillSubmissionRow[] }>
/** List MCP submissions for the signed-in account. */
export function listMcpSubmissions(
  name: string | undefined,
  options: SubmissionOptions,
): Promise<{ available: boolean; signedIn: boolean; rows: SkillSubmissionRow[] }>
