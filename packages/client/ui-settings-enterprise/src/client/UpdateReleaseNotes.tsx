/**
 * Release-notes view shown over the center chat column after the Desktop client
 * starts on a newly published version. It renders the release as Markdown until
 * closed and is not a modal dialog.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, MarkdownText, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: declares the shell.overlay slot.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { EnterprisePolicySnapshot } from '../types.ts'
import type { EnterprisePolicyState } from './policy-controller.ts'
import css from './UpdateReleaseNotes.module.css'

const SEEN_VERSION_KEY = 'dsh.enterprise.updateNotes.seenVersion'
const DISMISSED_VERSION_KEY = 'dsh.enterprise.updateNotes.dismissedVersion'
const MARKDOWN_BLOCK = /^(?:#{1,6}\s|[-*+]\s|\d+\.\s|>|```|\|)/

/** Host data the release-notes view receives. */
export interface UpdateReleaseNotesInjected {
  /** Latest policy read state. */
  hooks: { policy: HostObservable<EnterprisePolicyState> }
  /** Whether this renderer runs inside the Desktop shell that delivers updates. */
  desktop: boolean
  /**
   * Read the policy when this view has no snapshot yet.
   * @returns fulfillment after the attempt settles.
   */
  ensure: () => Promise<void>
}

/** Composed release-notes props. */
export type UpdateReleaseNotesProps =
  PropsRuntime<'main.overlay'> & PropsLocale<'settings.enterprise'> & InjectFace<UpdateReleaseNotesInjected>

/** @param key - localStorage key. @returns the stored value, or null when unreadable. */
function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch (_error) {
    // Storage can be unavailable in hardened renderer contexts.
    return null
  }
}

/** @param key - localStorage key. @param value - version marker to persist. */
function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch (_error) {
    // A failed acknowledgement leaves the view usable; it closes in memory.
  }
}

/**
 * Convert published release fields into one Markdown document. A summary keeps
 * its own Markdown; release items that are not already Markdown blocks become
 * a list item so plain one-line items still render as a list.
 * @param notes - short release summary, empty when none was published.
 * @param releaseNotes - detailed release items in display order.
 * @returns Markdown source, empty when the release carries no notes.
 */
export function releaseNotesMarkdown(notes: string, releaseNotes: readonly string[]): string {
  const parts: string[] = []
  const summary = notes.trim()
  if (summary !== '') parts.push(summary)
  const items = releaseNotes.map(note => note.trim()).filter(note => note !== '')
  if (items.length > 0) {
    parts.push(items.map(item => (MARKDOWN_BLOCK.test(item) ? item : `- ${item}`)).join('\n'))
  }
  return parts.join('\n\n')
}

interface ReleaseContent {
  readonly notes: string
  readonly releaseNotes: readonly string[]
  readonly rollbackReason: string
}

/**
 * Pick the release content that belongs to the installed version, preferring the
 * published channel update over the history entry.
 * @param policy - current deployment policy snapshot.
 * @param installed - running client version.
 * @returns release fields, or undefined when the version has no recorded release.
 */
function installedRelease(policy: EnterprisePolicySnapshot, installed: string): ReleaseContent | undefined {
  if (policy.update !== null && policy.update.version === installed) {
    return {
      notes: policy.update.notes,
      releaseNotes: policy.update.releaseNotes,
      rollbackReason: policy.update.rollbackReason,
    }
  }
  const release = policy.updateHistory.find(entry => entry.version === installed)
  if (release === undefined) return undefined
  return {
    notes: release.notes,
    releaseNotes: release.releaseNotes,
    rollbackReason: release.rollbackReason,
  }
}

interface ShownRelease {
  readonly version: string
  readonly rollbackReason: string
  readonly markdown: string
}

/**
 * Render the release notes of a freshly installed Desktop version over the
 * center chat column until the user closes them.
 * @param props - localized copy, latest policy state, and the Desktop flag.
 * @returns the center-column notes view, or null when there is nothing to show.
 */
export function UpdateReleaseNotes({ t, usePolicy, desktop, ensure }: UpdateReleaseNotesProps): ReactNode {
  const state = usePolicy(snapshot => snapshot)
  const policy = state.policy
  const installed = state.compliance?.version ?? ''
  const [shown, setShown] = useState<ShownRelease | null>(null)
  useEffect(() => { void ensure() }, [ensure])
  useEffect(() => {
    if (!desktop || policy === undefined || installed === '') return
    const seen = readStored(SEEN_VERSION_KEY)
    const justUpdated = seen !== null && seen !== installed
    const currentRelease = policy.update !== null && policy.update.version === installed
    if (seen !== installed) writeStored(SEEN_VERSION_KEY, installed)
    if (!justUpdated && !currentRelease) return
    if (readStored(DISMISSED_VERSION_KEY) === installed) return
    const release = installedRelease(policy, installed)
    if (release === undefined) return
    const markdown = releaseNotesMarkdown(release.notes, release.releaseNotes)
    const rollbackReason = release.rollbackReason.trim()
    if (rollbackReason === '' && markdown === '') return
    setShown(previous => previous !== null && previous.version === installed
      && previous.rollbackReason === rollbackReason && previous.markdown === markdown
      ? previous
      : { version: installed, rollbackReason, markdown })
  }, [desktop, installed, policy])
  const close = useCallback((): void => {
    if (shown !== null) writeStored(DISMISSED_VERSION_KEY, shown.version)
    setShown(null)
  }, [shown])
  useEffect(() => {
    if (shown === null) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [close, shown])
  const labels = useMemo<MarkdownLabels>(() => ({
    code: {
      copyLabel: t('markdownCopy'),
      copiedLabel: t('markdownCopied'),
      toolbarLabels: {
        codeLabel: t('codeBlockTitle'),
        wrapLabel: t('codeBlockWrap'),
        unwrapLabel: t('codeBlockUnwrap'),
      },
    },
    footnotes: t('markdownFootnotes'),
  }), [t])
  if (shown === null) return null
  const rollback = shown.rollbackReason !== ''
  const title = rollback
    ? t('rollbackNotesScreenTitle', { version: shown.version })
    : t('releaseNotesScreenTitle', { version: shown.version })
  return (
    <section className={css.screen} role="region" aria-label={title} data-window-drag-exclude>
      <div className={css.sheet}>
        <header className={css.header}>
          <div>
            <span className={css.eyebrow}>{rollback ? t('rollbackBadge') : t('releaseNotes')}</span>
            <h1 className={css.title}>{title}</h1>
          </div>
          <Button size="sm" onClick={close}>{t('releaseNotesClose')}</Button>
        </header>
        <div className={css.body}>
          {rollback && (
            <section className={css.rollbackCard} aria-label={t('rollbackNotes')}>
              <span className={css.rollbackLabel}>{t('rollbackNotes')}</span>
              <p className={css.rollbackReason}>{shown.rollbackReason}</p>
            </section>
          )}
          {shown.markdown !== '' && (rollback
            ? (
              <section className={css.releaseSection} aria-label={t('releaseNotes')}>
                <span className={css.releaseSectionLabel}>{t('releaseNotes')}</span>
                <MarkdownText text={shown.markdown} labels={labels} />
              </section>
            )
            : <MarkdownText text={shown.markdown} labels={labels} />)}
        </div>
      </div>
    </section>
  )
}
