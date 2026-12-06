/** The product documentation page: the bundled official documentation site. */
import { useId } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './DocsSection.module.css'

type DocsSectionProps = PropsRuntime<'settings.section'> & PropsLocale<'settings.docs'>

/** Relative entry of the embedded Chinese documentation site. */
const DOCS_ENTRY = 'docs/guide/quickstart'

/**
 * @param props - settings section owner seats and the page's localized copy.
 * @returns the documentation page, with the offline site filling the content area.
 */
export function DocsSection({ t }: DocsSectionProps) {
  const headingId = useId()
  const docsUrl = new URL(DOCS_ENTRY, document.baseURI).href
  return (
    <section className={css.section} aria-labelledby={headingId}>
      <header className={css.header}>
        <h2 id={headingId} className={css.title}>{t('title')}</h2>
        <p className={css.subtitle}>{t('subtitle')}</p>
      </header>
      <iframe
        className={css.frame}
        src={docsUrl}
        title={t('frameTitle')}
        aria-labelledby={headingId}
      />
    </section>
  )
}
