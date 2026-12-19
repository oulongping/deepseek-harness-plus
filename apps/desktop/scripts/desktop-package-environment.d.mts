/** Select local test defaults or platform release settings without changing the caller's environment. */

/**
 * Select local unsigned build defaults, reading optional account-service update settings from `.env.shared` and `.env.macos` on macOS without inheriting release settings.
 * @param platform Target platform; only macOS reads optional update settings from the shared and macOS files.
 * @param environment Parent environment, retained for build tools, networking and update overrides.
 * @param appRoot Desktop application directory containing the optional `.env.shared` and `.env.macos`.
 * @returns Unsigned build environment with the standard application identifier and no update policy.
 */
export function localUnsignedPackageEnvironment(platform?: NodeJS.Platform, environment?: NodeJS.ProcessEnv, appRoot?: string): NodeJS.ProcessEnv

/**
 * Read a machine preset when selected, otherwise optional shared `.env.shared` plus the target's required dotenv; platform values override shared values and no ambient release fallback applies.
 * PACKAGE_TEST_RELEASE_ID overrides the test preset only; blank retains its configured ID.
 * PACKAGE_MACOS_ZIP_COMPRESSION_LEVEL overrides the Mac file setting with 3 or 7; an empty value is invalid.
 * Any defined Mac ZIP override rejects Windows, including an empty value; nonempty Windows overrides reject macOS.
 * PACKAGE_WINDOWS_COMPRESSION_LEVEL selects 3 or 7 for Windows workflow builds; blank retains the file setting.
 * @param platform Target platform.
 * @param environment Parent environment, retained only for unrelated build tools.
 * @param appRoot Desktop application directory; relative credential paths resolve here.
 * @param options Unsigned presets and Windows preparation-only presets never read signing credentials.
 * @returns Isolated environment with file-owned release settings.
 */
export function loadDesktopPackageEnvironment(
  platform: 'win32' | 'darwin' | 'linux',
  environment?: NodeJS.ProcessEnv,
  appRoot?: string,
  options?: { unsigned?: boolean, prepareOnly?: boolean },
): NodeJS.ProcessEnv

/**
 * Validate the packaging mode before preparation without invoking a token or Apple's services.
 * @param environment Selected local defaults or file-owned release settings.
 * @param target Selected release target.
 * @param options Explicit packaging mode.
 * @returns Nothing.
 */
export function validateDesktopPackageEnvironment(
  environment: NodeJS.ProcessEnv,
  target: { platform: 'win32' | 'darwin' | 'linux', arch: string },
  options?: { unsigned?: boolean, prepareOnly?: boolean, skipNotarization?: boolean },
): void
