// @vitest-environment jsdom
/** The product documentation page renders the bundled offline site in a frame. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { DocsIcon } from '../src/client/DocsIcon.tsx'
import { DocsSection } from '../src/client/DocsSection.tsx'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const t = (key: keyof typeof zh) => zh[key]

function documentationFrame(): HTMLIFrameElement {
  const frame = document.querySelector('iframe')
  if (frame === null) throw new Error('documentation frame missing')
  return frame
}

it('renders the localized heading, offline note, documentation frame, and browser action', () => {
  const props = { t } as ComponentProps<typeof DocsSection>
  render(<DocsSection {...props} />)

  const heading = screen.getByRole('heading', { name: zh.title })
  expect(screen.getByText(zh.subtitle)).toBeDefined()
  const frame = documentationFrame()
  expect(frame.src).toBe(new URL('docs/guide/quickstart', document.baseURI).href)
  expect(frame.title).toBe(zh.frameTitle)
  expect(frame.getAttribute('aria-labelledby')).toBe(heading.id)
  expect(screen.getByRole('button', { name: zh.openInBrowser })).toBeDefined()
})

it('opens the embedded documentation entry in a browser tab', () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const props = { t } as ComponentProps<typeof DocsSection>
  render(<DocsSection {...props} />)

  fireEvent.click(screen.getByRole('button', { name: zh.openInBrowser }))
  expect(open).toHaveBeenCalledWith(
    new URL('docs/guide/quickstart', document.baseURI).href, '_blank', 'noopener,noreferrer',
  )
})

it('opens the Desktop documentation on the owned Host origin', () => {
  vi.stubGlobal('__DSH_TRANSPORT__', { streamBaseUrl: 'http://127.0.0.1:43210' })
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const props = { t } as ComponentProps<typeof DocsSection>
  render(<DocsSection {...props} />)

  fireEvent.click(screen.getByRole('button', { name: zh.openInBrowser }))
  expect(open).toHaveBeenCalledWith('http://127.0.0.1:43210/docs/guide/quickstart', '_blank', 'noopener,noreferrer')
})

it('keeps the current documentation page when the frame has navigated', () => {
  vi.stubGlobal('__DSH_TRANSPORT__', { streamBaseUrl: 'http://127.0.0.1:43210' })
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const props = { t } as ComponentProps<typeof DocsSection>
  render(<DocsSection {...props} />)
  Object.defineProperty(documentationFrame(), 'contentWindow', {
    configurable: true,
    value: { location: { href: 'dsh-app://app/docs/reference/api?q=1#top' } },
  })

  fireEvent.click(screen.getByRole('button', { name: zh.openInBrowser }))
  expect(open).toHaveBeenCalledWith('http://127.0.0.1:43210/docs/reference/api?q=1#top', '_blank', 'noopener,noreferrer')
})

it('renders the navigation glyph at the requested size', () => {
  const props = { size: 20 } as ComponentProps<typeof DocsIcon>
  const { container } = render(<DocsIcon {...props} />)

  const glyph = container.querySelector('svg')
  if (glyph === null) throw new Error('documentation glyph missing')
  expect(glyph.getAttribute('width')).toBe('20')
  expect(glyph.getAttribute('height')).toBe('20')
})
