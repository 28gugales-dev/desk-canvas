import { useSyncExternalStore } from 'react'
import { fmt } from './store.ts'

export type CalEvent = { id: string; title: string; start: Date; end: Date; allDay: boolean; calendar: string; color: string; location: string }

// One poller for the whole app: it runs while at least one component subscribes.
let events: CalEvent[] = []
const subs = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined

async function pull() {
  try {
    const [res, prefs] = await Promise.all([
      fetch('/events.json', { cache: 'no-store' }),
      // public/calendars.json (gitignored, optional): { "hide": ["Calendar name"] } keeps shared calendars off the board.
      fetch('/calendars.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
    if (!res.ok) return
    const data = (await res.json()) as { events: (Omit<CalEvent, 'start' | 'end'> & { start: string; end: string })[] }
    const hide: unknown[] = Array.isArray(prefs?.hide) ? prefs.hide : []
    events = data.events.filter((e) => !hide.includes(e.calendar)).map((e) => ({ ...e, start: new Date(e.start), end: new Date(e.end) }))
    subs.forEach((cb) => cb())
  } catch {
    // Network or bad JSON: keep the last good list.
  }
}

function subscribe(cb: () => void) {
  subs.add(cb)
  if (subs.size === 1) {
    void pull()
    timer = setInterval(pull, 5 * 60_000)
  }
  return () => {
    subs.delete(cb)
    if (subs.size === 0) clearInterval(timer)
  }
}

export function useEvents(): CalEvent[] {
  return useSyncExternalStore(subscribe, () => events)
}

// Exclusive end: an all-day event ends at local midnight of the day after its last day.
// Zero-length timed events count on their start day.
export function eventsOn(list: CalEvent[], key: string): CalEvent[] {
  const [y, m, d] = key.split('-').map(Number)
  const from = new Date(y, m - 1, d)
  const to = new Date(y, m - 1, d + 1)
  return list
    .filter((e) => e.start < to && (e.start >= from || e.end > from))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime())
}

export const eventTime = (e: CalEvent) => (e.allDay ? 'all day' : fmt(e.start, { hour: 'numeric', minute: '2-digit' }))
