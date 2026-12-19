export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

/**
 * Fetch a small document with a deadline and a byte cap.
 *
 * @param {string} url
 * @param {{ timeoutMs?: number, maxBytes?: number, accept?: string }} [options]
 * @returns {Promise<Buffer>}
 */
export async function fetchBytes(url, { timeoutMs = 15000, maxBytes = 2 * 1024 * 1024, accept = 'application/json, text/markdown, text/plain, */*' } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const declared = Number(response.headers.get('content-length') || 0)
    if (Number.isFinite(declared) && declared > maxBytes) throw new Error('内容超过大小限制')
    if (!response.body) {
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length > maxBytes) throw new Error('内容超过大小限制')
      return buffer
    }
    const reader = response.body.getReader()
    const chunks = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        try { await reader.cancel() } catch { /* ignore */ }
        throw new Error('内容超过大小限制')
      }
      chunks.push(Buffer.from(value))
    }
    return Buffer.concat(chunks)
  } catch (err) {
    if (controller.signal.aborted) throw new Error('请求超时')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchText(url, options = {}) {
  const buffer = await fetchBytes(url, options)
  return buffer.toString('utf8')
}
