/**
 * Single entry point for this distribution's enterprise merge and deployment tools.
 *
 * Keeping one root package script avoids a long block of private script lines in
 * the upstream-owned `package.json`. Each subcommand runs its tool with the same
 * arguments and exit status.
 *
 * Usage: pnpm enterprise <command> [...args]
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')

/** Tool script and fixed arguments for one subcommand. */
interface Command {
  readonly script: string
  readonly args?: readonly string[]
}

const COMMANDS: Readonly<Record<string, Command>> = {
  brand: { script: 'apply-brand.ts' },
  deploy: { script: 'render-deployment.ts' },
  'deploy:check': { script: 'render-deployment.ts', args: ['--check'] },
  guards: { script: 'verify-guards.ts' },
  merge: { script: 'merge-upstream.ts' },
  'merge-commit': { script: 'verify-merge-commit.ts' },
  pairing: { script: 'sync-translation-pairing.ts' },
  'post-merge': { script: 'post-merge.ts' },
  policy: { script: 'verify-merge-policy.ts' },
  'protected:refresh': { script: 'refresh-protected.ts' },
  reconcile: { script: 'reconcile-merge.ts' },
  surface: { script: 'verify-upstream-surface.ts' },
  versions: { script: 'sync-private-versions.ts' },
}

const [name, ...rest] = process.argv.slice(2)
const command = name === undefined ? undefined : COMMANDS[name]
if (command === undefined) {
  const names = Object.keys(COMMANDS).sort().join(' | ')
  process.stderr.write(`usage: pnpm enterprise <${names}> [...args]\n`)
  process.exit(2)
}

const result = spawnSync('node_modules/.bin/tsx', [
  resolve(root, 'enterprise/tools', command.script),
  ...(command.args ?? []),
  ...rest,
], { cwd: root, stdio: 'inherit' })
if (result.error !== undefined) throw result.error
process.exit(result.status ?? 1)
