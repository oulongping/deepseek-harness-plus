import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const consoleStyles = readFileSync(new URL('../src/console.css', import.meta.url), 'utf8')

function topLevelSelectors(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors: string[] = []
  let depth = 0
  let atRuleDepth = 0
  let prelude = ''
  for (const character of withoutComments) {
    if (character === '{') {
      const header = prelude.trim()
      if (header.startsWith('@')) {
        if (depth === 0) atRuleDepth = 1
        else if (atRuleDepth > 0) atRuleDepth += 1
      } else if (atRuleDepth === 0) {
        for (const selector of header.split(',')) {
          const normalized = selector.replace(/\s+/g, ' ').trim()
          if (normalized !== '') selectors.push(normalized)
        }
      }
      depth += 1
      prelude = ''
    } else if (character === '}') {
      depth -= 1
      if (depth === 0) atRuleDepth = 0
      else if (atRuleDepth > 1) atRuleDepth -= 1
      prelude = ''
    } else if (character === ';' && depth === 0) {
      prelude = ''
    } else {
      prelude += character
    }
  }
  return selectors
}

test('styles.css defines every top-level selector once', () => {
  const selectors = topLevelSelectors(styles)
  const duplicates = selectors.filter((selector, index) => selectors.indexOf(selector) !== index)
  assert.deepEqual([...new Set(duplicates)], [])
})

test('tree-label styles live only in styles.css', () => {
  assert.ok(topLevelSelectors(styles).includes('.tree-label'))
  assert.ok(!topLevelSelectors(consoleStyles).includes('.tree-label'))
})
