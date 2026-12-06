/** Number, currency, and date formatting shared by console views. */

/**
 * Formats a count with compact Chinese units.
 *
 * @param value number to format
 * @returns compact number text
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Math.abs(value) >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}K`
  return new Intl.NumberFormat('zh-CN').format(value)
}

/**
 * Formats an amount in Chinese yuan.
 *
 * @param value amount
 * @returns currency text
 */
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)
}

/**
 * Formats an ISO timestamp for the console.
 *
 * @param value ISO timestamp or null
 * @returns local date-time text
 */
export function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

/**
 * Formats an ISO timestamp as a recent relative time.
 *
 * @param value ISO timestamp or null
 * @returns relative text such as `3 分钟前`, falling back to the absolute date past a week
 */
export function formatRelative(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60_000)
  if (diffMinutes < 1) return '刚刚'
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} 小时前`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return '昨天'
  if (diffDays < 7) return `${diffDays} 天前`
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short' }).format(date)
}

/**
 * Formats a byte count for a plugin package.
 *
 * @param value bytes, or null when no package was uploaded
 * @returns compact size text
 */
export function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}
