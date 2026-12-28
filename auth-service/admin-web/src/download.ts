/**
 * Saves a binary response as a browser download.
 *
 * The anchor is attached to the document and the object URL is revoked on a later task because
 * Safari and Firefox cancel downloads when the URL is revoked synchronously after the click.
 *
 * @param blob response body
 * @param filename suggested file name
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Serializes rows as a UTF-8 CSV with a spreadsheet byte-order mark.
 *
 * @param rows cell values
 * @returns CSV text
 */
export function toCsv(rows: Array<Array<string | number>>): string {
  return `\uFEFF${rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\n')}`
}

/**
 * Downloads rows as a CSV file.
 *
 * @param rows cell values
 * @param filename suggested file name
 */
export function downloadCsv(rows: Array<Array<string | number>>, filename: string): void {
  downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), filename)
}
