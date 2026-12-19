import DOMPurify from 'dompurify'
import { marked, type Tokens } from 'marked'

const renderer = new marked.Renderer()

renderer.link = function ({ href, title, tokens }: Tokens.Link) {
  const label = this.parser.parseInline(tokens)
  const titleAttr = title ? ` title="${title.replace(/"/g, '&quot;')}"` : ''
  const safeHref = href.replace(/"/g, '&quot;')
  return `<a href="${safeHref}"${titleAttr} target="_blank" rel="noopener noreferrer">${label}</a>`
}

marked.use({ gfm: true, breaks: true, renderer })

function parseMarkdown(source: string | null | undefined): string {
  const value = source?.trim() ?? ''
  if (!value) return ''
  return marked.parse(value, { async: false })
}

export function renderMarkdown(source: string | null | undefined): string {
  return DOMPurify.sanitize(parseMarkdown(source), { ADD_ATTR: ['target', 'rel'] })
}

export function markdownToText(source: string | null | undefined): string {
  const html = parseMarkdown(source)
  if (!html) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}
