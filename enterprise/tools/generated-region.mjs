/**
 * Shared decision for `merge=generated-region`: a document whose fork changes
 * stay inside a generator-owned marker region takes upstream's copy when the
 * fork copy still matches the merge base outside that region.
 */

const REGION = /<!-- BEGIN GENERATED [^>]*-->[\s\S]*?<!-- END GENERATED [^>]*-->/u

/**
 * @param {string} text - file content.
 * @returns {string | undefined} content with the generated region collapsed, or undefined without one.
 */
export function stripGeneratedRegion(text) {
  if (!REGION.test(text)) return undefined
  return text.replace(REGION, '<!-- GENERATED REGION -->')
}

/**
 * @param {string} base - merge-base content.
 * @param {string} ours - fork content.
 * @param {string} theirs - upstream content.
 * @returns {string | undefined} upstream content to keep when ours matches base outside the region, otherwise undefined.
 */
export function mergeGeneratedRegion(base, ours, theirs) {
  const baseOutside = stripGeneratedRegion(base)
  const oursOutside = stripGeneratedRegion(ours)
  if (baseOutside === undefined || oursOutside === undefined) return undefined
  return oursOutside === baseOutside ? theirs : undefined
}
