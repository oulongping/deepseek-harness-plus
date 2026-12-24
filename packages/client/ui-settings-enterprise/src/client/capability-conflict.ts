/**
 * Localized conflict explanations shared by enterprise market warnings and Plugins badges.
 * @module @deepseek-ai/dsh-client-ui-settings-enterprise/src/client/capability-conflict
 */
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { EnterpriseLocalCapability } from '../types.ts'
import type { EnterpriseLocaleKey } from './locales.ts'

/**
 * Explain how one local capability conflicts with its enterprise market package.
 * @param capability - local entry sharing the enterprise market package name.
 * @param t - localized copy.
 * @returns the localized conflict explanation.
 */
export function conflictMessage(capability: EnterpriseLocalCapability, t: Translate<EnterpriseLocaleKey>): string {
  const name = capability.title || capability.name
  switch (capability.kind) {
    case 'skill':
      return capability.enabled === false
        ? t('marketConflictSkillOff', { name })
        : t('marketConflictSkillOn', { name })
    case 'expert': return t('marketConflictExpert', { name })
    case 'mcp': return t('marketConflictMcp', { name })
  }
}

/**
 * Find the local capability sharing one enterprise market package name.
 * @param packages - local capabilities keyed by enterprise market package name.
 * @param packageName - enterprise market package name.
 * @returns the matching local capability, when present.
 */
export function localCapabilityConflict(
  packages: Readonly<Record<string, EnterpriseLocalCapability>>,
  packageName: string,
): EnterpriseLocalCapability | undefined {
  return Object.hasOwn(packages, packageName) ? packages[packageName] : undefined
}
