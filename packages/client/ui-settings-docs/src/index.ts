/**
 * Product documentation settings page, node half. The empty apply keeps the
 * package's Loader row; the browser half owns the page through
 * exports["./client"], discovered from the package.json dsh.client declaration.
 */

/** Host plugin body — the documentation page has no Host-side behavior. */
export function apply(): void {}
