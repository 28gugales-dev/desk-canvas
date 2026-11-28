// Run: node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextDue, parseCapture } from '../src/parse.ts'

const ref = new Date(2026, 10, 28, 10) // Sat Nov 28 2026, 10:00

test('date and text come out of a reminder sentence', () => {
  const p = parseCapture('remind me dec 3 to study for physics', ref)
  assert.equal(p.text, 'study for physics')
  assert.equal(p.due?.toDateString(), 'Thu Dec 03 2026')
  assert.equal(p.allDay, true)
  assert.equal(p.repeat, 'none')
})

test('a past date rolls forward and a wrong weekday is flagged', () => {
  const p = parseCapture('remind me tuesday 11/20 something about studying for physics', ref)
  assert.equal(p.due?.getFullYear(), 2027)
  assert.match(p.warning ?? '', /not Tue/)
  assert.equal(p.text, 'something about studying for physics')
})

test('a time makes it a timed reminder', () => {
  const p = parseCapture('tomorrow at 5pm call mom', ref)
  assert.equal(p.allDay, false)
  assert.equal(p.due?.getHours(), 17)
  assert.equal(p.text, 'call mom')
})

test('repeat rules', () => {
  const w = parseCapture('every monday gym', ref)
  assert.equal(w.repeat, 'weekly')
  assert.equal(w.due?.getDay(), 1)
  assert.equal(w.text, 'gym')
  const d = parseCapture('drink water daily', ref)
  assert.equal(d.repeat, 'daily')
  assert.ok(d.due)
})

test('no date means no due date', () => {
  const p = parseCapture('buy graph paper', ref)
  assert.equal(p.due, null)
  assert.equal(p.text, 'buy graph paper')
})

test('nextDue skips past occurrences', () => {
  const mon = new Date(2026, 10, 2, 9) // Mon Nov 2
  assert.equal(nextDue(mon, 'weekly', ref).toDateString(), 'Mon Nov 30 2026')
  assert.equal(nextDue(mon, 'monthly', ref).toDateString(), 'Wed Dec 02 2026')
})
