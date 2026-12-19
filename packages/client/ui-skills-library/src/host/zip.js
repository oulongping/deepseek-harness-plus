import zlib from 'node:zlib'

export function isZip(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b &&
    (buffer[2] === 3 || buffer[2] === 5 || buffer[2] === 7) && (buffer[3] === 4 || buffer[3] === 6 || buffer[3] === 8)
}

/**
 * Read a ZIP archive (stored or deflate entries) without dependencies.
 * ZIP64 and encrypted entries are refused.
 *
 * @param {Buffer} buffer
 * @returns {{ path: string, data: Buffer }[]}
 */
export function unzip(buffer, { maxFiles = 500, maxTotalBytes = 48 * 1024 * 1024, maxEntryBytes = 12 * 1024 * 1024 } = {}) {
  if (!isZip(buffer)) throw new Error('不是有效的 .zip 文件')
  if (buffer.length > 24 * 1024 * 1024) throw new Error('压缩包超过 24 MB 上限')

  const min = Math.max(0, buffer.length - 65557)
  let eocd = -1
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 .zip 文件')

  const total = buffer.readUInt16LE(eocd + 10)
  const cdSize = buffer.readUInt32LE(eocd + 12)
  const cdOffset = buffer.readUInt32LE(eocd + 16)
  if (total === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new Error('暂不支持 ZIP64 压缩包，请改用文件夹上传或重新压缩')
  }
  if (total > maxFiles) throw new Error(`压缩包内文件过多（${total} 个，上限 ${maxFiles} 个）`)
  if (cdOffset + cdSize > buffer.length) throw new Error('ZIP 目录损坏')

  const files = []
  let p = cdOffset
  let totalBytes = 0

  for (let n = 0; n < total; n++) {
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 目录损坏')
    const flags = buffer.readUInt16LE(p + 8)
    const method = buffer.readUInt16LE(p + 10)
    const compSize = buffer.readUInt32LE(p + 20)
    const uncompSize = buffer.readUInt32LE(p + 24)
    const nameLen = buffer.readUInt16LE(p + 28)
    const extraLen = buffer.readUInt16LE(p + 30)
    const commentLen = buffer.readUInt16LE(p + 32)
    const localOffset = buffer.readUInt32LE(p + 42)
    const nameBytes = buffer.subarray(p + 46, p + 46 + nameLen)
    let name = nameBytes.toString('utf8').replace(/\\/g, '/')
    p += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (flags & 0x1) throw new Error(`不支持加密的压缩包：${name}`)
    if (uncompSize > maxEntryBytes) throw new Error(`压缩包内文件过大：${name}`)
    totalBytes += uncompSize
    if (totalBytes > maxTotalBytes) throw new Error('压缩包解压后过大')

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('ZIP 文件头损坏')
    }
    const localNameLen = buffer.readUInt16LE(localOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compSize > buffer.length) throw new Error(`ZIP 文件数据不完整：${name}`)
    const raw = buffer.subarray(dataStart, dataStart + compSize)

    let content
    if (method === 0) {
      content = Buffer.from(raw)
    } else if (method === 8) {
      try {
        content = zlib.inflateRawSync(raw, { maxOutputLength: maxEntryBytes })
      } catch (err) {
        throw new Error(`解压失败：${name}（${err && err.message ? err.message : '数据损坏'}）`)
      }
    } else {
      throw new Error(`不支持的压缩方式（${method}）：${name}`)
    }
    if (content.length > maxEntryBytes) throw new Error(`压缩包内文件过大：${name}`)
    files.push({ path: name, data: content })
    if (files.length > maxFiles) throw new Error(`压缩包内文件过多（上限 ${maxFiles} 个）`)
  }

  return files
}
