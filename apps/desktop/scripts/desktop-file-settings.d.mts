/** Read file-owned packaging settings without loading packaging dependencies. */

/**
 * Read an explicitly selected dotenv without exposing credential-bearing parser errors.
 * @param path - Selected file; relative file settings resolve beside it.
 * @param accepts - Whether this file may declare a setting.
 * @returns Validated file settings.
 */
export function readDesktopPackageSettings(path: string, accepts: (name: string) => boolean): Record<string, string>

/**
 * Read an optional dotenv, rejecting unaccepted settings unless they are explicitly ignored.
 * @param path - Optional dotenv path.
 * @param accepts - Whether this file may declare a setting.
 * @param options - Unaccepted settings are ignored only when explicitly requested.
 * @returns Accepted settings, or an empty object when the file is absent.
 */
export function readOptionalDesktopPackageSettings(path: string, accepts: (name: string) => boolean, options?: { ignoreUnaccepted?: boolean }): Record<string, string>
