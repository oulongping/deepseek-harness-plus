/** Display helpers shared by the public desktop installer listings. */
import type { PublicDesktopUpdatePackageRow } from './api'

/**
 * Formats an installer target code for display.
 *
 * @param target installer target code such as `mac-arm64`
 * @returns human-readable platform label
 */
export function targetLabel(target: string): string {
  if (target === 'win-x64') return 'Windows · x64'
  if (target === 'win-arm64') return 'Windows · arm64'
  if (target === 'mac-arm64') return 'macOS · arm64'
  if (target === 'mac-x64') return 'macOS · x64'
  if (target === 'linux-x64') return 'Linux · x64'
  return target
}

/**
 * Formats an installer target code as a platform name without architecture.
 *
 * @param target installer target code such as `win-x64`
 * @returns platform name
 */
export function targetPlatformName(target: string): string {
  if (target.startsWith('win')) return 'Windows'
  if (target.startsWith('mac')) return 'macOS'
  if (target.startsWith('linux')) return 'Linux'
  return target
}

/**
 * Formats the architecture portion of an installer target code.
 *
 * @param target installer target code such as `mac-arm64`
 * @returns architecture label
 */
export function targetArchLabel(target: string): string {
  if (target === 'mac-arm64') return 'Apple 芯片 · arm64'
  if (target === 'mac-x64') return 'Intel 芯片 · x64'
  if (target === 'win-arm64') return 'arm64'
  if (target === 'win-x64' || target === 'linux-x64') return 'x64'
  return target
}

/**
 * Formats an update channel code for display.
 *
 * @param channel channel code such as `stable`
 * @returns localized channel label
 */
export function channelLabel(channel: string): string {
  const value = channel.trim().toLowerCase()
  if (value === 'stable') return '稳定版'
  if (value === 'beta') return '测试版'
  return channel || '稳定版'
}

/**
 * Formats an installer byte count for display.
 *
 * @param size size in bytes
 * @returns compact size label
 */
export function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/**
 * Joins the supported-system labels declared by an installer row.
 *
 * @param pkg installer row
 * @returns supported-system text, or an empty string when unspecified
 */
export function targetSystemRequirement(pkg: PublicDesktopUpdatePackageRow): string {
  return (pkg.supportedSystems ?? []).join(' · ')
}
