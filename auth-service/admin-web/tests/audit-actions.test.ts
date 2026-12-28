import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const enumSource = readFileSync(
  new URL('../../backend/src/main/java/com/dsh/auth/audit/AuditAction.java', import.meta.url),
  'utf8',
)
const viewSource = readFileSync(new URL('../src/views/AuditView.vue', import.meta.url), 'utf8')

test('audit console labels cover every backend audit action', () => {
  const actions = [...enumSource.matchAll(/^\s{2}([A-Z_]+),?\s*$/gm)].map((match) => match[1])
  const labels = new Set(
    [...viewSource.matchAll(/^\s{2}([A-Z_]+): '/gm)].map((match) => match[1]),
  )
  assert.ok(actions.length > 0, 'expected audit actions in AuditAction.java')
  const missing = actions.filter((action) => !labels.has(action))
  assert.deepEqual(missing, [])
})
