import { getAccessToken, redirectToLogin } from './oidc'

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/+$/,
  '',
)

export interface User {
  id: string
  username: string
  displayName: string
  email: string | null
  status: 'ACTIVE' | 'DISABLED'
  roles: string[]
  dshInstance: string | null
  hostUrl: string | null
  clientAuthorized: boolean
  createdAt: string
  updatedAt: string
}

export interface Me {
  id: string
  username: string
  displayName: string
  email: string | null
  roles: string[]
  permissions: string[]
  dshInstance: string | null
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  size: number
}

export interface AuditEntry {
  id: string
  actor: string
  action: string
  targetType: string | null
  targetId: string | null
  outcome: 'SUCCESS' | 'FAILURE'
  ipAddress: string | null
  detail: string | null
  createdAt: string
}

export interface InstanceInfo {
  userId: string
  username: string
  displayName: string
  dshInstance: string
  hostUrl: string | null
  status: 'ACTIVE' | 'DISABLED'
}

export interface CreateUserInput {
  username: string
  password: string
  displayName: string
  email: string | null
  roles: string[]
  dshInstance: string | null
  hostUrl: string | null
}

export interface UpdateUserInput {
  displayName?: string
  email?: string
  roles?: string[]
  dshInstance?: string
  hostUrl?: string
  status?: 'ACTIVE' | 'DISABLED'
  clientAuthorized?: boolean
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken()
  if (!token) {
    redirectToLogin()
    throw new Error('登录已过期，请重新登录')
  }

  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (response.status === 401) {
    redirectToLogin()
    throw new Error('登录已过期，请重新登录')
  }
  if (!response.ok) {
    let message =
      response.status === 403 ? '当前账号没有管理权限' : `请求失败（HTTP ${response.status}）`
    try {
      const failure = (await response.json()) as { message?: string }
      if (failure.message) {
        message = failure.message
      }
    } catch {
      // Error bodies are optional; keep the status-only message.
    }
    throw new Error(message)
  }
  if (response.status === 204) {
    return undefined as T
  }
  const text = await response.text()
  if (text === '') {
    return undefined as T
  }
  return JSON.parse(text) as T
}

/**
 * Sends an authenticated request for binary or upload responses and converts failures into typed
 * errors, sharing the token and 401 handling of {@link request}.
 *
 * @param path API path below the configured base URL
 * @param init fetch options
 * @param fallbackMessage error message template where `{status}` is replaced by the HTTP status
 * @returns successful response
 */
async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  fallbackMessage = '请求失败（HTTP {status}）',
): Promise<Response> {
  const token = await getAccessToken()
  if (!token) {
    redirectToLogin()
    throw new Error('登录已过期，请重新登录')
  }
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (response.status === 401) {
    redirectToLogin()
    throw new Error('登录已过期，请重新登录')
  }
  if (!response.ok) {
    let message = fallbackMessage.replace('{status}', String(response.status))
    try {
      const failure = (await response.json()) as { message?: string }
      if (failure.message) {
        message = failure.message
      }
    } catch {
      // Error bodies are optional; keep the fallback message.
    }
    throw new Error(message)
  }
  return response
}

/**
 * Returns the signed-in administrator.
 *
 * @returns account summary
 */
export function fetchMe(): Promise<Me> {
  return request<Me>('/api/admin/me')
}

/**
 * Lists accounts inside the caller's data scope.
 *
 * @param query username, display-name, or email fragment
 * @param page zero-based page index
 * @param size page size
 * @param role optional role filter
 * @param status optional account status filter
 * @returns one page of accounts
 */
export function listUsers(
  query: string,
  page: number,
  size: number,
  role = '',
  status = '',
): Promise<Page<User>> {
  const params = new URLSearchParams({ query, page: String(page), size: String(size) })
  if (role !== '') params.set('role', role)
  if (status !== '') params.set('status', status)
  return request<Page<User>>(`/api/admin/users?${params.toString()}`)
}

/**
 * Grants or revokes client authorization for a batch of accounts.
 *
 * @param userIds selected account ids
 * @param clientAuthorized whether client access is granted
 * @returns updated accounts
 */
export function bulkSetClientAuthorized(
  userIds: string[],
  clientAuthorized: boolean,
): Promise<User[]> {
  return request<User[]>('/api/admin/users/client-authorization', {
    method: 'PATCH',
    body: JSON.stringify({ userIds, clientAuthorized }),
  })
}

/**
 * Grants or revokes client authorization for every member in one organization scope.
 *
 * @param input organization scope and target authorization state
 * @returns number of accounts whose authorization state changed
 */
export function setClientAuthorizedScope(input: {
  department: string
  team: string
  clientAuthorized: boolean
}): Promise<{ updated: number }> {
  return request<{ updated: number }>('/api/admin/users/client-authorization/scope', {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

/**
 * Replaces the department and team assignment of a batch of accounts.
 *
 * @param userIds selected account ids
 * @param department target department, or an empty string to clear
 * @param team target team, or an empty string to clear
 */
export function bulkUpdateOrg(
  userIds: string[],
  department: string,
  team: string,
): Promise<void> {
  return request<void>('/api/admin/enterprise/users/org', {
    method: 'PATCH',
    body: JSON.stringify({ userIds, department, team }),
  })
}

/**
 * Creates an account.
 *
 * @param input account fields
 * @returns the created account
 */
export function createUser(input: CreateUserInput): Promise<User> {
  return request<User>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

/**
 * Updates an account.
 *
 * @param id account UUID
 * @param input changed fields
 * @returns the updated account
 */
export function updateUser(id: string, input: UpdateUserInput): Promise<User> {
  return request<User>(`/api/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

/**
 * Replaces an account password and revokes its authorizations.
 *
 * @param id account UUID
 * @param password new password
 */
export function resetPassword(id: string, password: string): Promise<void> {
  return request<void>(`/api/admin/users/${id}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

/**
 * Revokes an account's refresh tokens and consents.
 *
 * @param id account UUID
 */
export function revokeSessions(id: string): Promise<void> {
  return request<void>(`/api/admin/users/${id}/revoke-sessions`, { method: 'POST' })
}

export interface UserSessionRow {
  id: string
  clientId: string
  grantType: string
  scopes: string
  issuedAt: string | null
  accessTokenExpiresAt: string | null
  refreshTokenExpiresAt: string | null
  active: boolean
}

export function fetchUserSessions(id: string): Promise<UserSessionRow[]> {
  return request<UserSessionRow[]>(`/api/admin/users/${id}/sessions`)
}

export function revokeUserSession(id: string, sessionId: string): Promise<void> {
  return request<void>(`/api/admin/users/${id}/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}

export interface InviteResult {
  delivered: boolean
  inviteUrl: string
  message: string
}

export function inviteUser(id: string): Promise<InviteResult> {
  return request<InviteResult>(`/api/admin/users/${encodeURIComponent(id)}/invite`, {
    method: 'POST',
  })
}

export function changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
  return request<void>('/api/account/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

/**
 * Deletes an account.
 *
 * @param id account UUID
 */
export function deleteUser(id: string): Promise<void> {
  return request<void>(`/api/admin/users/${id}`, { method: 'DELETE' })
}

/**
 * Lists account-to-instance bindings.
 *
 * @returns bindings ordered by username
 */
export function listInstances(): Promise<InstanceInfo[]> {
  return request<InstanceInfo[]>('/api/admin/instances')
}

/**
 * Lists audit records newest first.
 *
 * @param page zero-based page index
 * @param size page size
 * @param filters optional text, action, and outcome filters
 * @returns one page of records
 */
export function listAudit(
  page: number,
  size: number,
  filters: { query?: string; action?: string; outcome?: string } = {},
): Promise<Page<AuditEntry>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) })
  if (filters.query) params.set('query', filters.query)
  if (filters.action) params.set('action', filters.action)
  if (filters.outcome) params.set('outcome', filters.outcome)
  return request<Page<AuditEntry>>(`/api/admin/audit?${params.toString()}`)
}

export async function exportAudit(
  filters: { query?: string; action?: string; outcome?: string } = {},
): Promise<Blob> {
  const params = new URLSearchParams()
  if (filters.query) params.set('query', filters.query)
  if (filters.action) params.set('action', filters.action)
  if (filters.outcome) params.set('outcome', filters.outcome)
  const suffix = params.toString() === '' ? '' : `?${params.toString()}`
  const response = await authorizedFetch(
    `/api/admin/audit/export${suffix}`,
    {},
    '导出失败（HTTP {status}）',
  )
  return response.blob()
}

export type ModelProviderProtocol = 'anthropic' | 'openai-chat' | 'openai-responses'

export interface ModelProvider {
  id: string
  name: string
  endpoint: string
  credentialRef: string
  enabled: boolean
  protocol: ModelProviderProtocol
}

export interface ModelEntry {
  id: string
  name: string
  providerId: string
  provider: string
  capabilities: string[]
  enabled: boolean
  contextWindow: number
  inputPrice: number
  outputPrice: number
}

export interface ModelScope {
  scope: string
  modelIds: string[]
  defaultModel: string
}

export interface ProviderCredentialStatus {
  providerId: string
  configured: boolean
  updatedAt: string | null
  maskedKey: string | null
}

export interface UpdateChannel {
  channel: string
  version: string
  rolloutPercent: number
  mandatory: boolean
  paused: boolean
  publishedAt: string | null
  deadline: string | null
  notes: string
  releaseNotes: string[]
  target: string
  supportedSystems: string[]
  allowDowngrade: boolean
  rollbackReason: string
}

export interface UpdateReleaseRow {
  id: string
  channel: string
  version: string
  target: string
  supportedSystems: string[]
  rolloutPercent: number
  mandatory: boolean
  paused: boolean
  publishedAt: string
  deadline: string | null
  notes: string | null
  releaseNotes: string[]
  rollbackReason: string
  createdBy: string | null
  createdAt: string
}

export interface UpdateBatch {
  department: string
  target: number
  upgraded: number
  status: 'PAUSED' | 'COMPLETE' | 'IN_PROGRESS' | 'PENDING'
}

export interface UpdateCheck {
  id: string
  title: string
  detail: string
  status: 'PASS' | 'WARN' | 'FAIL'
}

export interface UpdateRollout {
  update: UpdateChannel
  batches: UpdateBatch[]
  checks: UpdateCheck[]
  target: number
  upgraded: number
}

export interface ProviderHealth {
  providerId: string
  name: string
  endpoint: string
  credentialConfigured: boolean
  authenticated: boolean
  reachable: boolean
  statusCode: number | null
  latencyMs: number
  checkedAt: string
  error: string | null
}

export interface SystemSettings {
  orgName: string
  adminEmail: string
  sessionTtlMinutes: number
  auditRetentionDays: number
  usageRetentionDays: number
  diagnosticsUpload: boolean
  allowCustomModels: boolean
  mfaRequired: boolean
  passwordMinLength: number
  passwordRequireComplexity: boolean
  ssoIssuer: string
  webhookUrl: string
  webhookCrashAlerts: boolean
  webhookQuotaAlerts: boolean
  webhookAuditAlerts: boolean
  webhookSecret: string
  licenseSubject: string
  licenseExpiresAt: string
  licenseSeats: number
}

export interface WebhookTestResult {
  delivered: boolean
  statusCode: number | null
  latencyMs: number
  error: string | null
}

export interface LicenseStatus {
  subject: string
  expiresAt: string
  seats: number
  usedSeats: number
  status: 'VALID' | 'WARNING' | 'EXPIRED' | 'OVER_SEATS' | 'UNLICENSED' | 'INVALID'
  daysRemaining: number
  source?: string
  enforced?: boolean
}

export interface ClientPolicy {
  minVersion: string
  updateChannel: string
  telemetryEnabled: boolean
  allowedPlatforms: string[]
  allowExternalEndpoints: boolean
}

export interface PolicyGroup {
  name: string
  departments: string[]
  minVersion: string
  updateChannel: string
  telemetryEnabled: boolean | null
}

export interface QuotaDefaults {
  monthlyTokens: number
  monthlyCost: number
  overLimitAction: string
  degradeModel: string
}

export interface EnterpriseConfig {
  providers: ModelProvider[]
  models: ModelEntry[]
  modelScopes: ModelScope[]
  defaultModel: string
  reasoningEffort: string
  updates: UpdateChannel[]
  system: SystemSettings
  clientPolicy: ClientPolicy
  policyGroups: PolicyGroup[]
  quotaDefaults: QuotaDefaults
  toolScopes: ToolScope[]
  configVersion: number
}

export interface UsageSummary {
  inputTokens: number
  outputTokens: number
  tokens: number
  requests: number
  cost: number
}

export interface ModelUsage {
  model: string
  inputTokens: number
  outputTokens: number
  tokens: number
  requests: number
  cost: number
}

export interface DepartmentUsage {
  department: string
  tokens: number
  requests: number
  cost: number
  members: number
}

export interface DailyUsage {
  date: string
  inputTokens: number
  outputTokens: number
  requests: number
  cost: number
}

export interface UsageResponse {
  summary: UsageSummary
  models: ModelUsage[]
  departments: DepartmentUsage[]
  days: DailyUsage[]
  windowDays: number
}

export interface ReconciliationRow {
  username: string
  displayName: string
  deviceNames: string
  model: string
  localTokens: number
  reportedTokens: number
  diffPercent: number
  lastReportedAt: string
  status: 'OK' | 'MISMATCH' | 'MISSING'
}

export interface ReconciliationResponse {
  rows: ReconciliationRow[]
  days: number
  mismatches: number
}

export interface Overview {
  members: number
  activeMembers: number
  disabledMembers: number
  clients: number
  auditToday: number
  pendingReviews: number
  usage: UsageSummary
  indexUrl: string
  recentAudit: AuditEntry[]
}

export interface PermissionDescriptor {
  id: string
  label: string
}

export interface RoleDefinition {
  id: string
  name: string
  description: string
  builtIn: boolean
  dataScope: string
  permissions: string[]
  userCount: number
}

export interface RoleDefinitions {
  roles: RoleDefinition[]
  permissions: PermissionDescriptor[]
}

export interface RoleInput {
  name: string
  description: string
  dataScope: string
  permissions: string[]
}

export interface TeamSummary {
  team: string
  members: number
  activeMembers: number
  authorizedMembers: number
}

export interface OrgUnit {
  department: string
  members: number
  activeMembers: number
  authorizedMembers: number
  teams: TeamSummary[]
}

export interface OrgResponse {
  units: OrgUnit[]
  totalMembers: number
  unassigned: number
}

export interface ScimStatus {
  configured: boolean
  createdAt: string | null
  lastSyncAt: string | null
  endpoint: string
}

export interface ScimRotatedToken {
  token: string
  status: ScimStatus
}

export interface OrgMember {
  userId: string
  username: string
  displayName: string
  department: string | null
  team: string | null
  status: string
  roles: string[]
  dshInstance: string | null
  hostUrl: string | null
  lastLoginAt: string | null
  clientAuthorized: boolean
}

export interface OrgMembersSummary {
  total: number
  active: number
  disabled: number
  authorized: number
  unauthorized: number
}

export interface OrgMembersResponse {
  items: OrgMember[]
  total: number
  page: number
  size: number
  summary: OrgMembersSummary
}

export interface OrgMembersQuery {
  query?: string
  status?: string
  authorization?: string
  department?: string
  team?: string
  page?: number
  size?: number
}

export interface SearchHit {
  id: string
  title: string
  subtitle: string
  route: string
}

export interface SearchResponse {
  users: SearchHit[]
  clients: SearchHit[]
  plugins: SearchHit[]
}

export interface QuotaLedgerRow {
  date: string
  userId: string
  username: string
  displayName: string
  model: string
  inputTokens: number
  outputTokens: number
  tokens: number
  requests: number
  cost: number
}

export interface QuotaLedgerResponse {
  month: string
  rows: QuotaLedgerRow[]
  totalTokens: number
  totalCost: number
}

export interface IdentitySettings {
  issuer: string
  dshRedirectUris: string[]
  adminRedirectUris: string[]
  adminConsoleOrigins: string[]
}

export interface ClientRow {
  userId: string
  username: string
  displayName: string
  dshInstance: string
  hostUrl: string | null
  department: string | null
  team: string | null
  status: string
  version: string | null
  lastSeenAt: string | null
  deviceId: string | null
  deviceName: string | null
  platform: string | null
  arch: string | null
  policyVersion: string | null
  policyGroup: string | null
  policyUpToDate: boolean
  online: boolean
  compliant: boolean
  complianceIssues: string[]
  updateStatus: string | null
  revoked: boolean
}

export interface DiagnosticRow {
  id: string
  userId: string
  username: string
  displayName: string
  deviceId: string
  deviceName: string
  platform: string
  arch: string
  appVersion: string
  kind: string
  message: string
  detail: string
  createdAt: string
}

export interface DiagnosticsResponse {
  items: DiagnosticRow[]
  total: number
  page: number
  size: number
}

export interface TokenRow {
  id: string
  userId: string
  username: string
  displayName: string
  name: string
  prefix: string
  createdAt: string
  expiresAt: string | null
  lastUsedAt: string | null
  revokedAt: string | null
}

export interface CreatedToken {
  token: TokenRow
  value: string
}

export interface ToolScope {
  scope: string
  allowed: string[]
  denied: string[]
}

export interface ClientGroup {
  key: string
  primary: ClientRow
  rows: ClientRow[]
  installationCount: number
}

export interface ClientVersionSummary {
  version: string | null
  total: number
  online: number
}

export interface ClientTargetSummary {
  target: string
  version: string | null
  count: number
}

export interface ClientSummary {
  installations: number
  offlineInstallations: number
  devices: number
  onlineDevices: number
  offlineDevices: number
  pendingUpdateDevices: number
  nonCompliantDevices: number
  versions: ClientVersionSummary[]
  targets: ClientTargetSummary[]
}

export interface ClientFacets {
  departments: string[]
  versions: string[]
}

export interface ClientsResponse {
  items: ClientGroup[]
  total: number
  page: number
  size: number
  summary: ClientSummary
  facets: ClientFacets
  policy: ClientPolicy
}

export interface ClientQuery {
  query?: string
  department?: string
  status?: string
  version?: string
  groupBy?: 'user' | 'installation'
  page?: number
  size?: number
}

export interface QuotaRow {
  userId: string
  username: string
  displayName: string
  department: string | null
  monthlyTokens: number
  monthlyCost: number
  usedTokens: number
  usedCost: number
  tokenPercent: number
  costPercent: number
  mainModel: string
  quotaSource: 'USER' | 'DEPARTMENT' | 'DEFAULT'
}

export interface OrgQuotaRow {
  department: string
  monthlyTokens: number
  monthlyCost: number
  overLimitAction: string
  degradeModel: string
  usedTokens: number
  usedCost: number
  tokenPercent: number
  costPercent: number
  members: number
  configured: boolean
  nearLimitMembers: number
  overLimitMembers: number
}

export interface OrgQuotaInput {
  monthlyTokens: number
  monthlyCost: number
  overLimitAction: string
  degradeModel: string
}

export interface QuotaSummary {
  members: number
  totalTokens: number
  totalCost: number
  activeMembers: number
  personalCount: number
  overCount: number
  nearCount: number
  totalCostLimit: number
}

export interface QuotaResponse {
  month: string
  items: QuotaRow[]
  total: number
  page: number
  size: number
  summary: QuotaSummary
  defaults: QuotaDefaults
  organizations: OrgQuotaRow[]
}

export interface QuotaQuery {
  query?: string
  department?: string
  status?: string
  sort?: string
  page?: number
  size?: number
}

export interface PluginEntry {
  id: string
  name: string
  title: string
  version: string
  spec: string
  registry: string | null
  description: string | null
  detail: string | null
  icon: string | null
  tags: string | null
  visibility: string
  distribution: string
  type: string
  status: 'APPROVED' | 'REVIEW' | 'REJECTED' | 'DISABLED'
  installs: number
  downloads: number
  calls: number
  createdAt: string
  updatedAt: string
  submittedBy: string | null
  submittedAt: string | null
  artifactSize: number | null
}

export interface PluginGroup {
  name: string
  status: PluginEntry['status']
  primary: PluginEntry
  versions: PluginEntry[]
}

export interface PluginCounts {
  ALL: number
  APPROVED: number
  REVIEW: number
  REJECTED: number
  DISABLED: number
}

export interface PluginCatalogResponse {
  items: PluginGroup[]
  total: number
  page: number
  size: number
  counts: PluginCounts
}

export interface PluginQuery {
  query?: string
  status?: string
  type?: string
  page?: number
  size?: number
}

export interface PluginInput {
  name: string
  title: string
  version: string
  spec: string
  registry: string
  description: string
  icon: string
  tags: string
  visibility: string
  distribution: string
  type: string
  status: string
}

export function fetchOverview(): Promise<Overview> {
  return request<Overview>('/api/admin/enterprise/overview')
}

export function fetchUsage(days: number): Promise<UsageResponse> {
  return request<UsageResponse>(`/api/admin/enterprise/usage?days=${days}`)
}

export function fetchReconciliation(days: number): Promise<ReconciliationResponse> {
  return request<ReconciliationResponse>(`/api/admin/enterprise/usage/reconciliation?days=${days}`)
}

export async function exportUsage(days: number): Promise<Blob> {
  const response = await authorizedFetch(
    `/api/admin/enterprise/usage/export?days=${days}`,
    {},
    '导出失败（HTTP {status}）',
  )
  return response.blob()
}

export async function downloadPluginArtifact(id: string): Promise<Blob> {
  const response = await authorizedFetch(
    `/api/admin/enterprise/plugins/${id}/artifact`,
    {},
    '下载插件包失败（HTTP {status}）',
  )
  return response.blob()
}

export async function uploadPluginArtifact(id: string, file: File): Promise<PluginEntry> {
  const body = new FormData()
  body.append('file', file)
  const response = await authorizedFetch(
    `/api/admin/enterprise/plugins/${id}/artifact`,
    { method: 'POST', body },
    '上传插件包失败（HTTP {status}）',
  )
  return (await response.json()) as PluginEntry
}

export function fetchRoleDefinitions(): Promise<RoleDefinitions> {
  return request<RoleDefinitions>('/api/admin/enterprise/roles/definitions')
}

export function createRole(input: RoleInput): Promise<RoleDefinition> {
  return request<RoleDefinition>('/api/admin/enterprise/roles', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateRole(id: string, input: RoleInput): Promise<RoleDefinition> {
  return request<RoleDefinition>(`/api/admin/enterprise/roles/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function deleteRole(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/roles/${id}`, { method: 'DELETE' })
}

export function fetchOrg(): Promise<OrgResponse> {
  return request<OrgResponse>('/api/admin/enterprise/org')
}

export function fetchOrgMembers(params: OrgMembersQuery = {}): Promise<OrgMembersResponse> {
  const search = new URLSearchParams()
  if (params.query) search.set('query', params.query)
  if (params.status) search.set('status', params.status)
  if (params.authorization) search.set('authorization', params.authorization)
  if (params.department) search.set('department', params.department)
  if (params.team) search.set('team', params.team)
  if (params.page !== undefined) search.set('page', String(params.page))
  if (params.size !== undefined) search.set('size', String(params.size))
  const suffix = search.toString()
  return request<OrgMembersResponse>(
    `/api/admin/enterprise/org/members${suffix === '' ? '' : `?${suffix}`}`,
  )
}

export function searchAdmin(query: string): Promise<SearchResponse> {
  return request<SearchResponse>(`/api/admin/enterprise/search?query=${encodeURIComponent(query)}`)
}

export function fetchScimStatus(): Promise<ScimStatus> {
  return request<ScimStatus>('/api/admin/enterprise/scim')
}

export function rotateScimToken(): Promise<ScimRotatedToken> {
  return request<ScimRotatedToken>('/api/admin/enterprise/scim/token', { method: 'POST' })
}

export function updateOrg(userId: string, input: { department: string; team: string }): Promise<void> {
  return request<void>(`/api/admin/enterprise/users/${userId}/org`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

export function createOrgDepartment(name: string): Promise<void> {
  return request<void>('/api/admin/enterprise/org/departments', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

export function renameOrgDepartment(currentName: string, name: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/org/departments/${encodeURIComponent(currentName)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })
}

export function deleteOrgDepartment(name: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/org/departments/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  })
}

export function createOrgTeam(department: string, name: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/org/departments/${encodeURIComponent(department)}/teams`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

export function renameOrgTeam(department: string, currentName: string, name: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/org/departments/${encodeURIComponent(department)}/teams/${encodeURIComponent(currentName)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    },
  )
}

export function deleteOrgTeam(department: string, name: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/org/departments/${encodeURIComponent(department)}/teams/${encodeURIComponent(name)}`,
    { method: 'DELETE' },
  )
}

export function fetchClients(params: ClientQuery = {}): Promise<ClientsResponse> {
  const search = new URLSearchParams()
  if (params.query) search.set('query', params.query)
  if (params.department) search.set('department', params.department)
  if (params.status) search.set('status', params.status)
  if (params.version) search.set('version', params.version)
  if (params.groupBy) search.set('groupBy', params.groupBy)
  if (params.page !== undefined) search.set('page', String(params.page))
  if (params.size !== undefined) search.set('size', String(params.size))
  const suffix = search.toString()
  return request<ClientsResponse>(
    `/api/admin/enterprise/clients${suffix === '' ? '' : `?${suffix}`}`,
  )
}

export function fetchClientSummary(): Promise<ClientSummary> {
  return request<ClientSummary>('/api/admin/enterprise/clients/summary')
}

export function fetchClientHistory(userId: string): Promise<ClientRow[]> {
  return request<ClientRow[]>(
    `/api/admin/enterprise/clients/${encodeURIComponent(userId)}/history`,
  )
}

export function deleteClientDevice(userId: string, deviceId: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/clients/${encodeURIComponent(userId)}/devices/${encodeURIComponent(deviceId)}`,
    { method: 'DELETE' },
  )
}

export function cleanupClientDevices(days: number): Promise<{ deleted: number }> {
  return request<{ deleted: number }>(
    `/api/admin/enterprise/clients/devices?days=${encodeURIComponent(String(days))}`,
    { method: 'DELETE' },
  )
}

export function revokeClientDevice(userId: string, deviceId: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/clients/${encodeURIComponent(userId)}/devices/${encodeURIComponent(deviceId)}/revoke`,
    { method: 'POST' },
  )
}

export function restoreClientDevice(userId: string, deviceId: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/clients/${encodeURIComponent(userId)}/devices/${encodeURIComponent(deviceId)}/revoke`,
    { method: 'DELETE' },
  )
}

export function fetchDiagnostics(query: string, page: number, size: number): Promise<DiagnosticsResponse> {
  const params = new URLSearchParams({ query, page: String(page), size: String(size) })
  return request<DiagnosticsResponse>(`/api/admin/enterprise/diagnostics?${params.toString()}`)
}

export function deleteDiagnostic(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/diagnostics/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface ProvisionBundle {
  userId: string
  username: string
  displayName: string
  dshInstance: string
  hostUrl: string
  expectedSubject: string
  issuer: string
  redirectUri: string
  pluginIndexUrl: string
  gatewayBaseUrl: string
  cordisPatch: string
  nginxSnippet: string
  steps: string[]
}

export function fetchProvisionBundle(userId: string): Promise<ProvisionBundle> {
  return request<ProvisionBundle>(`/api/admin/enterprise/instances/${encodeURIComponent(userId)}/provision`)
}

export function fetchTokens(userId?: string): Promise<TokenRow[]> {
  const query = userId === undefined || userId === '' ? '' : `?userId=${encodeURIComponent(userId)}`
  return request<TokenRow[]>(`/api/admin/enterprise/tokens${query}`)
}

export function createToken(userId: string, name: string, expiresAt: string | null): Promise<CreatedToken> {
  return request<CreatedToken>('/api/admin/enterprise/tokens', {
    method: 'POST',
    body: JSON.stringify({ userId, name, expiresAt }),
  })
}

export function revokeToken(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function fetchQuotas(params: QuotaQuery = {}): Promise<QuotaResponse> {
  const search = new URLSearchParams()
  if (params.query) search.set('query', params.query)
  if (params.department) search.set('department', params.department)
  if (params.status) search.set('status', params.status)
  if (params.sort) search.set('sort', params.sort)
  if (params.page !== undefined) search.set('page', String(params.page))
  if (params.size !== undefined) search.set('size', String(params.size))
  const suffix = search.toString()
  return request<QuotaResponse>(
    `/api/admin/enterprise/quotas${suffix === '' ? '' : `?${suffix}`}`,
  )
}

export function fetchOrgQuotas(): Promise<OrgQuotaRow[]> {
  return request<OrgQuotaRow[]>('/api/admin/enterprise/quotas/orgs')
}

export function fetchQuotaLedger(month: string): Promise<QuotaLedgerResponse> {
  const suffix = month === '' ? '' : `?month=${encodeURIComponent(month)}`
  return request<QuotaLedgerResponse>(`/api/admin/enterprise/quotas/ledger${suffix}`)
}

export async function exportQuotaLedger(month: string): Promise<Blob> {
  const response = await authorizedFetch(
    `/api/admin/enterprise/quotas/ledger/export?month=${encodeURIComponent(month)}`,
    {},
    '导出失败（HTTP {status}）',
  )
  return response.blob()
}

export function updateQuota(
  userId: string,
  input: { monthlyTokens: number; monthlyCost: number },
): Promise<QuotaRow> {
  return request<QuotaRow>(`/api/admin/enterprise/quotas/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function updateOrgQuota(department: string, input: OrgQuotaInput): Promise<OrgQuotaRow> {
  return request<OrgQuotaRow>(`/api/admin/enterprise/quotas/orgs/${encodeURIComponent(department)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export interface PublicPluginRow {
  id: string
  name: string
  title: string
  version: string
  description: string | null
  detail: string | null
  icon: string | null
  tags: string | null
  visibility: string
  distribution: string
  type: string
  installs: number
  downloads: number
  calls: number
  updatedAt: string
}

export interface PublicDesktopUpdatePackageRow {
  id: string
  channel: string
  version: string
  target: string
  supportedSystems: string[]
  filename: string
  size: number
  sha512: string
  uploadedAt: string
  downloadUrl: string
  notes: string
  releaseNotes: string[]
}

async function publicRequest<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`)
  if (!response.ok) {
    let message = `请求失败（HTTP ${response.status}）`
    try {
      const failure = (await response.json()) as { message?: string }
      if (failure.message) message = failure.message
    } catch {
      // Error bodies are optional; keep the status-only message.
    }
    throw new Error(message)
  }
  const text = await response.text()
  if (text === '') {
    return undefined as T
  }
  return JSON.parse(text) as T
}

/**
 * Lists approved enterprise plugins for the public homepage.
 *
 * @returns one row per approved plugin package
 */
export function fetchPublicPlugins(): Promise<PublicPluginRow[]> {
  return publicRequest<PublicPluginRow[]>('/api/enterprise/plugins')
}

/**
 * Lists uploaded desktop installers for the public homepage.
 *
 * @returns installer rows newest first
 */
export function fetchPublicDesktopUpdatePackages(): Promise<PublicDesktopUpdatePackageRow[]> {
  return publicRequest<PublicDesktopUpdatePackageRow[]>('/api/enterprise/updates/packages')
}

export function fetchPlugins(params: PluginQuery = {}): Promise<PluginCatalogResponse> {
  const search = new URLSearchParams()
  if (params.query) search.set('query', params.query)
  if (params.status) search.set('status', params.status)
  if (params.type) search.set('type', params.type)
  if (params.page !== undefined) search.set('page', String(params.page))
  if (params.size !== undefined) search.set('size', String(params.size))
  const suffix = search.toString()
  return request<PluginCatalogResponse>(
    `/api/admin/enterprise/plugins${suffix === '' ? '' : `?${suffix}`}`,
  )
}

export function createPlugin(input: PluginInput): Promise<PluginEntry> {
  return request<PluginEntry>('/api/admin/enterprise/plugins', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updatePlugin(id: string, input: PluginInput): Promise<PluginEntry> {
  return request<PluginEntry>(`/api/admin/enterprise/plugins/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function deletePlugin(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/plugins/${id}`, { method: 'DELETE' })
}

export function fetchEnterpriseConfig(): Promise<EnterpriseConfig> {
  return request<EnterpriseConfig>('/api/admin/enterprise/config')
}

export function saveEnterpriseConfig(config: EnterpriseConfig): Promise<EnterpriseConfig> {
  return request<EnterpriseConfig>('/api/admin/enterprise/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  })
}

export function fetchProviderCredentials(): Promise<ProviderCredentialStatus[]> {
  return request<ProviderCredentialStatus[]>('/api/admin/enterprise/providers/credentials')
}

export function saveProviderCredential(
  providerId: string,
  apiKey: string,
): Promise<ProviderCredentialStatus> {
  return request<ProviderCredentialStatus>(
    `/api/admin/enterprise/providers/${encodeURIComponent(providerId)}/credential`,
    { method: 'PUT', body: JSON.stringify({ apiKey }) },
  )
}

export function clearProviderCredential(providerId: string): Promise<void> {
  return request<void>(
    `/api/admin/enterprise/providers/${encodeURIComponent(providerId)}/credential`,
    { method: 'DELETE' },
  )
}

export function fetchUpdateHistory(): Promise<UpdateReleaseRow[]> {
  return request<UpdateReleaseRow[]>('/api/admin/enterprise/updates/history')
}

export function fetchUpdateRollout(target = ''): Promise<UpdateRollout> {
  const query = target === '' ? '' : `?target=${encodeURIComponent(target)}`
  return request<UpdateRollout>(`/api/admin/enterprise/updates/rollout${query}`)
}

export function fetchProviderHealth(): Promise<ProviderHealth[]> {
  return request<ProviderHealth[]>('/api/admin/enterprise/providers/health')
}

export function testWebhook(): Promise<WebhookTestResult> {
  return request<WebhookTestResult>('/api/admin/enterprise/webhook/test', { method: 'POST' })
}

export function fetchLicenseStatus(): Promise<LicenseStatus> {
  return request<LicenseStatus>('/api/admin/enterprise/license')
}

export function fetchIdentitySettings(): Promise<IdentitySettings> {
  return request<IdentitySettings>('/api/admin/enterprise/identity')
}

export function publishUpdate(input: UpdateChannel): Promise<UpdateReleaseRow> {
  return request<UpdateReleaseRow>('/api/admin/enterprise/updates/publish', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function rollbackUpdate(id: string, reason: string): Promise<UpdateReleaseRow> {
  return request<UpdateReleaseRow>(`/api/admin/enterprise/updates/${id}/rollback`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function deleteUpdateRelease(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/updates/${id}`, {
    method: 'DELETE',
  })
}

export interface DesktopUpdatePackageRow {
  id: string
  channel: string
  version: string
  target: string
  supportedSystems: string[]
  filename: string
  size: number
  sha512: string
  uploadedBy: string
  uploadedAt: string
  downloadUrl: string
}

export function fetchDesktopUpdatePackages(): Promise<DesktopUpdatePackageRow[]> {
  return request<DesktopUpdatePackageRow[]>('/api/admin/enterprise/updates/packages')
}

export function desktopUpdateDownloadUrl(path: string): string {
  return `${API_BASE}${path}`
}

export async function uploadDesktopUpdatePackage(input: {
  file: File
  channel: string
  version: string
  target: string
}): Promise<DesktopUpdatePackageRow> {
  const body = new FormData()
  body.append('file', input.file)
  body.append('channel', input.channel)
  body.append('version', input.version)
  body.append('target', input.target)
  const response = await authorizedFetch(
    '/api/admin/enterprise/updates/packages',
    { method: 'POST', body },
    '上传安装包失败（HTTP {status}）',
  )
  return (await response.json()) as DesktopUpdatePackageRow
}

export function deleteDesktopUpdatePackage(id: string): Promise<void> {
  return request<void>(`/api/admin/enterprise/updates/packages/${id}`, { method: 'DELETE' })
}

export interface FederationOidcView {
  enabled: boolean
  issuer: string
  clientId: string
  clientSecretConfigured: boolean
  scopes: string[]
  displayName: string
  provisionUsers: boolean
}

export interface FederationLdapView {
  enabled: boolean
  url: string
  baseDn: string
  userFilter: string
  userDnPattern: string
  bindDn: string
  bindPasswordConfigured: boolean
  emailAttribute: string
  displayNameAttribute: string
  departmentAttribute: string
  provisionUsers: boolean
  useStartTls: boolean
}

export interface FederationSamlView {
  enabled: boolean
  idpEntityId: string
  ssoUrl: string
  certificate: string
  metadataUrl: string
  displayName: string
  provisionUsers: boolean
  emailAttribute: string
  displayNameAttribute: string
  departmentAttribute: string
}

export interface FederationView {
  oidc: FederationOidcView
  ldap: FederationLdapView
  saml: FederationSamlView
}

export interface FederationUpdate {
  oidc?: Partial<Omit<FederationOidcView, 'clientSecretConfigured'>> & { clientSecret?: string }
  ldap?: Partial<Omit<FederationLdapView, 'bindPasswordConfigured'>> & { bindPassword?: string }
  saml?: Partial<FederationSamlView>
}

export function fetchFederation(): Promise<FederationView> {
  return request<FederationView>('/api/admin/enterprise/federation')
}

export function saveFederation(input: FederationUpdate): Promise<FederationView> {
  return request<FederationView>('/api/admin/enterprise/federation', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export interface FederationTestResult {
  ok: boolean
  message: string
}

export function testFederation(provider: 'oidc' | 'ldap' | 'saml'): Promise<FederationTestResult> {
  return request<FederationTestResult>('/api/admin/enterprise/federation/test', {
    method: 'POST',
    body: JSON.stringify({ provider }),
  })
}

export function samlMetadataUrl(): string {
  return `${API_BASE}/login/saml/metadata`
}
