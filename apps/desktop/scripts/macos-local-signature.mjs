/** Give local ad-hoc macOS bundles a stable update requirement. */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const runCodeSign = promisify(execFile)

/**
 * Re-sign one ad-hoc macOS bundle with a stable designated requirement.
 *
 * Squirrel.Mac checks an update against the running application's designated requirement.
 * An ad-hoc signature names the code hash, which changes for every build, so local builds
 * re-sign their outer bundle with an identifier requirement while nested ad-hoc code keeps its
 * own signature.
 *
 * @param {{
 *   appPath: string,
 *   appId: string,
 *   entitlements: string,
 *   runCommand?: (command: string, args: readonly string[]) => Promise<unknown>,
 * }} options - Bundle path, application identifier, entitlements file, and optional command runner.
 * @returns {Promise<void>} Resolves after the bundle is signed and passes strict deep verification.
 */
export async function applyMacOSLocalSignatureRequirement({ appPath, appId, entitlements, runCommand = runCodeSign }) {
  await runCommand('/usr/bin/codesign', [
    '--force',
    '--sign', '-',
    '--identifier', appId,
    '--requirements', `=designated => identifier "${appId}"`,
    '--options', 'runtime',
    '--entitlements', entitlements,
    appPath,
  ])
  await runCommand('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath])
}
