import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeHealth, parseHealthText } from '../src/health-data.ts'

test('reads numbers sent as text', () => {
  assert.deepEqual(normalizeHealth({ steps: '7,412', active: 412.6, flights: 'nope' }), { steps: 7412, active: 412.6 })
})

test('sleep in hours, minutes or seconds comes out in hours', () => {
  assert.equal(normalizeHealth({ sleep: 7.5 })?.sleep, 7.5)
  assert.equal(normalizeHealth({ sleep: 450 })?.sleep, 7.5)
  assert.equal(normalizeHealth({ sleep: 27000 })?.sleep, 7.5)
})

test('rejects junk and empty files', () => {
  assert.equal(normalizeHealth(null), null)
  assert.equal(normalizeHealth('hi'), null)
  assert.equal(normalizeHealth({ updated: 'today' }), null)
  assert.equal(normalizeHealth({ steps: -5 }), null)
})

test('repairs hand-written JSON from AI-built Shortcuts', () => {
  const text = '{{"steps": 682, "active": 18, "sleep": , "updated": "2026-11-28T03:33:11-05:00"}}'
  assert.deepEqual(parseHealthText(text), { steps: 682, active: 18, updated: '2026-11-28T03:33:11-05:00' })
  assert.deepEqual(parseHealthText('{"steps":"682","exercise":""}'), { steps: 682 })
  assert.equal(parseHealthText('not json'), null)
})
