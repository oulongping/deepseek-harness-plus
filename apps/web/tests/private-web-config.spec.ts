import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')

describe('private web vite config', () => {
  it('defaults the document title to the Plus product name', () => {
    expect(config).toContain("const DEFAULT_CLIENT_TITLE = 'DeepSeek Harness Plus'")
  })

  it('replaces any upstream title element when projecting the document title', () => {
    expect(config).toContain('html.replace(/<title>.*?<\\/title>/u, `<title>${title}</title>`)')
  })
})
