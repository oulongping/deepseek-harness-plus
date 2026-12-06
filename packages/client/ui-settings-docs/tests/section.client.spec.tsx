// @vitest-environment jsdom
/** The product documentation page renders the bundled offline site in a frame. */
import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, expect, it } from 'vitest'
import { DocsIcon } from '../src/client/DocsIcon.tsx'
import { DocsSection } from '../src/client/DocsSection.tsx'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof zh) => zh[key]

it('renders the localized heading, offline note, and documentation frame', () => {
  const props = { t } as ComponentProps<typeof DocsSection>
  render(<DocsSection {...props} />)

  const heading = screen.getByRole('heading', { name: zh.title })
  expect(screen.getByText(zh.subtitle)).toBeDefined()
  const frame = document.querySelector('iframe')
  if (frame === null) throw new Error('documentation frame missing')
  expect(frame.src).toBe(new URL('docs/guide/quickstart', document.baseURI).href)
  expect(frame.title).toBe(zh.frameTitle)
  expect(frame.getAttribute('aria-labelledby')).toBe(heading.id)
})

it('renders the navigation glyph at the requested size', () => {
  const props = { size: 20 } as ComponentProps<typeof DocsIcon>
  const { container } = render(<DocsIcon {...props} />)

  const glyph = container.querySelector('svg')
  if (glyph === null) throw new Error('documentation glyph missing')
  expect(glyph.getAttribute('width')).toBe('20')
  expect(glyph.getAttribute('height')).toBe('20')
})
