/**
 * One preset chip: its trigger, the menu of selectable presets, the Toast for
 * a refused selection, and the composer chip's notice above the trigger. The
 * new-session chip and the composer chip share it and supply their own
 * trigger classes, label node, and menu side.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  IconAgentPresetOutlineRegular, IconChevronDownOutlineRegular, IconWarningOutlineRegular, Menu, Toast,
  type MenuEntry, type MenuItem,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import { ComposerPresetNotice, type ComposerPresetNoticeProps } from './ComposerPresetNotice.tsx'
import type { AgentPresetSeatState } from './seat-store.ts'
import type { AgentPresetOption } from './settings-store.ts'
import { presetDisplayText } from './locales.ts'
import { requiresCodingTools } from './settings-store.ts'
import css from './PresetPicker.module.css'

/** Duration of a selection-refusal banner, including a revision becoming unavailable during a pick. */
const REFUSAL_HOLD_MS = 8000

/** Preset id prefix under which the skills library registers installed experts. */
const EXPERT_PRESET_PREFIX = 'skills-expert-'

/** Option count above which the picker offers search and folds experts into a submenu. */
const PICKER_SEARCH_THRESHOLD = 8

/** Scrolling viewport cap once the roster is long enough to search. */
const PICKER_VISIBLE_ROWS = 10

/** Synthetic row id of the folded expert submenu; no preset carries it. */
const EXPERTS_GROUP_ID = '__skills_experts__'

/** Classes of one chip's trigger, from the chip's own CSS module. */
export interface PresetPickerClasses {
  /** The Menu anchor wrapper around the trigger. */
  readonly anchor?: string | undefined
  /** The trigger button. */
  readonly trigger: string | undefined
  /** The preset glyph. */
  readonly icon: string | undefined
  /** The span holding the shown preset name. */
  readonly label: string | undefined
  /** The trailing chevron. */
  readonly chevron: string | undefined
}

/** Props of one preset chip. */
export interface PresetPickerProps extends PropsLocale<'settings.agentPreset'> {
  /** Chip snapshot: options, the shown preset, pending work, and the last refusal. */
  readonly state: AgentPresetSeatState
  /** Shared Developer tools preference; off hides the PTC and Minimal menu choices. */
  readonly developerTools: boolean
  /** Select one preset; resolves to a refusal, or undefined. */
  readonly select: (id: string) => Promise<string | undefined>
  /** Acknowledge the refusal whose Toast finished. */
  readonly dismissRefusal: (error: AgentPresetSeatState['error']) => void
  /** Trigger title while no refusal is pending. */
  readonly hint: string
  /** Accessible name of the trigger; omit when its visible label always names it. */
  readonly triggerLabel?: string
  /** Side of the trigger the menu opens on. */
  readonly side?: 'top' | 'bottom'
  /** Trigger classes. */
  readonly classes: PresetPickerClasses
  /** Content of the label span; the caller owns any animation of it. */
  readonly label: ReactNode
  /**
   * Copy and dismissal of the notice above the trigger; omit for a chip without one. The notice renders with the
   * trigger and leaves while the menu is open, since the menu opens over the same place.
   */
  readonly notice?: ComposerPresetNoticeProps | undefined
}

/** One menu row with its resolved display copy. */
interface PresetRow {
  readonly option: AgentPresetOption
  readonly name: string
  readonly description: string | undefined
}

/**
 * Render one preset chip.
 * @param props - chip state, callbacks, and trigger chrome.
 * @returns the trigger with its menu once the roster and the shown preset are known, and any pending refusal Toast.
 */
export function PresetPicker({
  state, developerTools, select, dismissRefusal, hint, triggerLabel, side, classes, label, notice, t,
}: PresetPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  // The seq keys the banner, so picking the same broken preset twice replays
  // it rather than leaving the first one silently in place.
  const toastSeq = useRef(0)
  const [toast, setToast] = useState<{ seq: number; error: Exclude<AgentPresetSeatState['error'], string | null> } | null>(null)

  useEffect(() => {
    if (state.error !== null && typeof state.error === 'object') {
      toastSeq.current += 1
      setToast({ seq: toastSeq.current, error: state.error })
    } else setToast(null)
  }, [state.error])

  const options = useMemo(
    () => state.options.filter(option => developerTools || !requiresCodingTools(option)),
    [state.options, developerTools],
  )

  useEffect(() => {
    setOpen(false)
    setQuery('')
  }, [developerTools, options.length])

  const closeMenu = useCallback((): void => { setOpen(false); setQuery('') }, [])
  const selectPreset = useCallback((id: string): void => {
    setOpen(false)
    setQuery('')
    void select(id)
  }, [select])

  const showSearch = options.length > PICKER_SEARCH_THRESHOLD
  const rows = useMemo<PresetRow[]>(() => options.map((option) => {
    const text = presetDisplayText(option, t)
    return { option, name: text.name, description: text.description }
  }), [options, t])
  const searchIndex = useMemo(() => showSearch
    ? new TextSearchIndex(rows, ({ name, description }) => ({
      fuzzy: [name],
      ...description === undefined ? {} : { substring: [description] },
    }))
    : undefined, [rows, showSearch])
  const items = useMemo<MenuEntry[]>(() => {
    const rowItem = ({ option, name, description }: PresetRow): MenuItem => ({
      id: option.id,
      // Name and description together: the id alone never says what a
      // preset does, which is why the roster carries display copy.
      label: (
        <span className={css.item}>
          <span className={css.itemName}>{name}</span>
          <span className={css.itemDesc}>{description ?? t('noDescription')}</span>
        </span>
      ),
    })
    const isExpert = (row: PresetRow): boolean => row.option.id.startsWith(EXPERT_PRESET_PREFIX)
    const experts = rows.filter(isExpert)
    const trimmed = query.trim()
    const foldExperts = showSearch && trimmed === '' && experts.length > 0
    const listed = foldExperts
      ? rows.filter(row => !isExpert(row))
      : trimmed === '' || searchIndex === undefined ? rows : searchIndex.search(query)
    const entries = listed.map(rowItem)
    if (foldExperts) {
      entries.push({
        id: EXPERTS_GROUP_ID,
        label: t('expertsGroup', { count: experts.length }),
        submenu: experts.map(rowItem),
      })
    }
    return entries
  }, [rows, showSearch, query, searchIndex, t])

  const ready = state.options.length > 0 && state.current !== ''
  const menuOpen = open && options.length > 0

  return (
    <>
      {ready && <Menu
        open={menuOpen}
        onClose={closeMenu}
        items={items}
        search={showSearch ? {
          label: t('pickerSearch'),
          value: query,
          onChange: setQuery,
          emptyMessage: t('pickerNoResults'),
          skipAutoFocusOnTouch: true,
        } : undefined}
        maxVisibleRows={showSearch ? PICKER_VISIBLE_ROWS : undefined}
        selectedId={state.current}
        onSelect={selectPreset}
        align="start"
        {...side === undefined ? {} : { side }}
        portal
        {...classes.anchor === undefined ? {} : { className: classes.anchor }}
        anchor={(
          <>
            <button
              type="button"
              className={classes.trigger}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              {...triggerLabel === undefined ? {} : { 'aria-label': triggerLabel }}
              title={(typeof state.error === 'object' ? state.error?.reason : state.error) ?? hint}
              disabled={state.busy || options.length === 0}
              onClick={() => { if (open) closeMenu(); else setOpen(true) }}
            >
              <IconAgentPresetOutlineRegular className={classes.icon} />
              <span className={classes.label}>{label}</span>
              <IconChevronDownOutlineRegular className={classes.chevron} />
            </button>
            {!menuOpen && notice !== undefined && <ComposerPresetNotice {...notice} />}
          </>
        )}
      />}
      {toast !== null && (
        <RefusalToast key={toast.seq} error={toast.error} t={t} dismiss={dismissRefusal} />
      )}
    </>
  )
}

/** The toast of one refused selection, acknowledging it once it has been shown. */
function RefusalToast({ error, t, dismiss }: {
  readonly error: Exclude<AgentPresetSeatState['error'], string | null>
  readonly t: PresetPickerProps['t']
  readonly dismiss: (error: AgentPresetSeatState['error']) => void
}) {
  const done = useCallback((): void => { dismiss(error) }, [dismiss, error])
  return (
    <Toast
      text={t('switchRefused', { name: presetDisplayText(error.preset, t).name, reason: error.reason })}
      icon={<IconWarningOutlineRegular />}
      holdMs={REFUSAL_HOLD_MS}
      // The composer card, which is the content column both chips belong
      // to — hence a page query, not `closest`. Absent, the banner centers
      // on the window, which is off-center whenever the sidebar is open.
      anchor={document.querySelector<HTMLElement>('[data-composer-card]')}
      onDone={done}
    />
  )
}
