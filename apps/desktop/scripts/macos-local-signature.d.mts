/** Give local ad-hoc macOS bundles a stable update requirement. */

/**
 * Re-sign one ad-hoc macOS bundle with a stable designated requirement.
 * Squirrel.Mac checks an update against the running application's designated requirement;
 * an ad-hoc requirement names the code hash and changes for every build.
 * @param options Bundle path, application identifier, entitlements file, and optional command runner.
 * @returns Resolves after the bundle is signed and passes strict deep verification.
 */
export function applyMacOSLocalSignatureRequirement(options: {
  appPath: string
  appId: string
  entitlements: string
  runCommand?: (command: string, args: readonly string[]) => Promise<unknown>
}): Promise<void>
