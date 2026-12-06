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
  createdAt: string
  updatedAt: string
}

export interface Me {
  id: string
  username: string
  displayName: string
  email: string | null
  roles: string[]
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
  if (response.status === 403) {
    throw new Error('当前账号没有管理权限')
  }
  if (!response.ok) {
    let message = `请求失败（HTTP ${response.status}）`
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
  return (await response.json()) as T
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
 * Lists accounts.
 *
 * @param query username or display-name fragment
 * @param page zero-based page index
 * @param size page size
 * @returns one page of accounts
 */
export function listUsers(query: string, page: number, size: number): Promise<Page<User>> {
  const params = new URLSearchParams({ query, page: String(page), size: String(size) })
  return request<Page<User>>(`/api/admin/users?${params.toString()}`)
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
 * @returns one page of records
 */
export function listAudit(page: number, size: number): Promise<Page<AuditEntry>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) })
  return request<Page<AuditEntry>>(`/api/admin/audit?${params.toString()}`)
}
