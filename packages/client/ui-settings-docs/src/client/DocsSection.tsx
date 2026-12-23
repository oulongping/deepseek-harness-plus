/** The product documentation page: the bundled official documentation site. */
import { useCallback, useId, useRef } from 'react'
import { Button, IconRightUpOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './DocsSection.module.css'

type DocsSectionProps = PropsRuntime<'settings.section'> & PropsLocale<'settings.docs'>

/** Relative entry of the embedded Chinese documentation site. */
const DOCS_ENTRY = 'docs/guide/quickstart'

/** Entry path used when the frame has not loaded a page yet. */
const DOCS_ENTRY_PATH = `/${DOCS_ENTRY}`

/** Current page of the embedded frame, or undefined when the frame cannot be read. */
function framePageUrl(frame: HTMLIFrameElement | null): URL | undefined {
  let href: string | undefined
  try {
    href = frame?.contentWindow?.location.href
  } catch (_error) {
    // A cross-origin frame cannot expose its location; the entry URL is used instead.
    return undefined
  }
  if (href === undefined) return undefined
  const url = new URL(href)
  return url.protocol === 'about:' ? undefined : url
}

/**
 * Resolve the documentation URL a separate browser tab opens. The embedded
 * frame keeps the current page; a Desktop frame lives on the app protocol, so
 * the owned Host origin serves the same bundled documentation over HTTP.
 * @param frame - embedded documentation frame, if mounted.
 * @returns the absolute URL to open in the browser.
 */
function browserDocsUrl(frame: HTMLIFrameElement | null): string {
  const page = framePageUrl(frame)
  const transport = (globalThis as { __DSH_TRANSPORT__?: { streamBaseUrl?: string } }).__DSH_TRANSPORT__
  if (transport?.streamBaseUrl !== undefined) {
    const path = page === undefined ? DOCS_ENTRY_PATH : `${page.pathname}${page.search}${page.hash}`
    return new URL(path, transport.streamBaseUrl).href
  }
  return page?.href ?? new URL(DOCS_ENTRY, document.baseURI).href
}

/**
 * @param props - settings section owner seats and the page's localized copy.
 * @returns the documentation page, with the offline site filling the content area.
 */
export function DocsSection({ t }: DocsSectionProps) {
  const headingId = useId()
  const frameRef = useRef<HTMLIFrameElement>(null)
  const docsUrl = new URL(DOCS_ENTRY, document.baseURI).href
  const openInBrowser = useCallback((): void => {
    window.open(browserDocsUrl(frameRef.current), '_blank', 'noopener,noreferrer')
  }, [])
  return (
    <section className={css.section} aria-labelledby={headingId}>
      <header className={css.header}>
        <div className={css.heading}>
          <h2 id={headingId} className={css.title}>{t('title')}</h2>
          <p className={css.subtitle}>{t('subtitle')}</p>
        </div>
        <Button variant="outline" size="sm" icon={<IconRightUpOutlineRegular size={13} />} onClick={openInBrowser}>
          {t('openInBrowser')}
        </Button>
      </header>
      <iframe
        ref={frameRef}
        className={css.frame}
        src={docsUrl}
        title={t('frameTitle')}
        aria-labelledby={headingId}
      />
    </section>
  )
}
