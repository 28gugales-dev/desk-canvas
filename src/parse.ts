import * as chrono from 'chrono-node'

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly'
export type Parsed = {
  text: string
  due: Date | null
  allDay: boolean
  repeat: Repeat
  /** Set when the typed weekday disagrees with the typed date, e.g. "tuesday 11/20" when 11/20 is a Saturday. */
  warning: string | null
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Turns "remind me tuesday 11/20 study for physics" into a task: text, due date, repeat rule. */
export function parseCapture(input: string, ref = new Date()): Parsed {
  let text = input.trim()
  let repeat: Repeat = 'none'

  const rep = text.match(/\b(every\s+day|daily|every\s+week|weekly|every\s+month|monthly|every(?=\s+(?:mon|tue|wed|thu|fri|sat|sun)))\b/i)
  if (rep) {
    const word = rep[1].toLowerCase()
    repeat = /day|daily/.test(word) ? 'daily' : /month/.test(word) ? 'monthly' : 'weekly'
    // "every tuesday" keeps "tuesday" for the date parser; the others are removed whole.
    text = text.slice(0, rep.index) + text.slice(rep.index! + rep[0].length)
  }

  let due: Date | null = null
  let allDay = true
  let warning: string | null = null
  const [r] = chrono.parse(text, ref, { forwardDate: true })
  if (r) {
    due = r.start.date()
    allDay = !r.start.isCertain('hour')
    if (allDay) due.setHours(9, 0, 0, 0)
    const wd = r.start.get('weekday')
    if (r.start.isCertain('weekday') && r.start.isCertain('day') && wd !== null && wd !== due.getDay())
      warning = `${due.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })} is a ${WEEKDAYS[due.getDay()]}, not ${WEEKDAYS[wd]}`
    text = text.slice(0, r.index) + text.slice(r.index + r.text.length)
  } else if (repeat === 'daily') {
    due = new Date(ref)
    due.setHours(9, 0, 0, 0)
  }

  text = text
    .replace(/\s+/g, ' ')
    .replace(/^\s*(remind me|reminder|todo)\b:?\s*/i, '')
    .replace(/^(to|about|that|on|at)\s+/i, '')
    .replace(/\s+(on|at|by)\s*$/i, '')
    .trim()

  return { text, due, allDay, repeat, warning }
}

/** Next occurrence of a repeating due date, strictly after `after`. */
export function nextDue(due: Date, repeat: Repeat, after = new Date()): Date {
  const d = new Date(due)
  if (repeat === 'none') return d
  do {
    if (repeat === 'daily') d.setDate(d.getDate() + 1)
    else if (repeat === 'weekly') d.setDate(d.getDate() + 7)
    else d.setMonth(d.getMonth() + 1)
  } while (d <= after)
  return d
}
