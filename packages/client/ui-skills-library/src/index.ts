/** Host entry for the expert, skill, and MCP library plugin. */
import Schema from '@deepseek-ai/schemastery'
import type { Context } from '@deepseek-ai/cordis'
import { apply as applyLibrary, inject, name } from './host/plugin.js'

/** Configuration of profile-provided discovery sources for the library. */
export interface Config {
  /** Skill discovery source addresses, each a JSON URL or GitHub / GitLab repository URL. */
  sources: string[]
  /** Expert discovery source addresses, each a JSON URL or GitHub / GitLab repository URL. */
  expertSources: string[]
  /** MCP discovery source addresses, each a JSON URL or GitHub / GitLab repository URL. */
  mcpSources: string[]
}

/** Configuration schema validated by the Loader. */
export const Config: Schema<Config> = Schema.object({
  sources: Schema.array(Schema.string()).default([]),
  expertSources: Schema.array(Schema.string()).default([]),
  mcpSources: Schema.array(Schema.string()).default([]),
})

export { inject, name }

/**
 * Register the skills-library routes, discovery sources, and expert preset integration.
 * @param ctx Host plugin context.
 * @param config Profile-configured discovery source addresses.
 */
export function apply(ctx: Context, config: Config): void {
  applyLibrary(ctx, config)
}
