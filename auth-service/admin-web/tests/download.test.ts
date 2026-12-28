import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toCsv } from '../src/download.ts'

test('csv output starts with a byte-order mark and quotes every cell', () => {
  const csv = toCsv([
    ['名称', '数量'],
    ['a"b', 2],
  ])
  assert.equal(csv.startsWith('\uFEFF'), true)
  assert.equal(csv, '\uFEFF"名称","数量"\n"a""b","2"')
})
