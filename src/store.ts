import { useEffect, useState, useSyncExternalStore } from 'react'
import { nextDue, type Repeat } from './parse.ts'

export type Task = {
  id: string
  text: string
  due: string | null // ISO datetime; for all-day tasks only the date matters
  allDay: boolean
  repeat: Repeat
  done: boolean
  doneAt: string | null
  createdAt: string
}
export type Habit = { id: string; name: string; days: string[] } // days: YYYY-MM-DD
export type ListItem = { id: string; text: string; done: boolean }
export type List = { id: string; name: string; items: ListItem[] }
type State = { tasks: Task[]; habits: Habit[]; lists: List[]; plan?: Record<string, string[]> } // plan: day → items ticked

const KEY = 'desk-canvas:data'

// Not crypto.randomUUID: that needs a secure context, and Plash may load the built file over file://.
export const uid = () => Math.random().toString(36).slice(2, 10)

// ---- dates ------------------------------------------------------------------
export const dayKey = (d: Date | string) => new Date(d).toLocaleDateString('en-CA') // YYYY-MM-DD, local time
export const startOfDay = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
export const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7)) // Monday
export const fmt = (d: Date | string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString(undefined, o)
export const timeOf = (t: Task) => (t.allDay || !t.due ? null : fmt(t.due, { hour: 'numeric', minute: '2-digit' }))

/** Re-renders every 30s so "today" rolls over at midnight on a wallpaper that never reloads. */
export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])
  return now
}

// ---- store ------------------------------------------------------------------
const item = (text: string, done = false): ListItem => ({ id: uid(), text, done })
const seedLists = (): List[] => [
  { id: uid(), name: 'School work', items: [item('Physics problem set'), item('Read ch. 7 for English'), item('Email Mr. Lee', true)] },
  { id: uid(), name: 'Personal', items: [item('Call grandma'), item('Clean desk')] },
]

function seed(): State {
  const now = new Date()
  const at = (days: number, h = 9) => {
    const d = addDays(startOfDay(now), days)
    d.setHours(h)
    return d.toISOString()
  }
  const task = (text: string, due: string | null, extra: Partial<Task> = {}): Task => ({
    id: uid(),
    text,
    due,
    allDay: true,
    repeat: 'none',
    done: false,
    doneAt: null,
    createdAt: now.toISOString(),
    ...extra,
  })
  return {
    tasks: [
      task('Type a reminder in the box above', at(0)),
      task('Physics problem set', at(0, 16), { allDay: false }),
      task('Missed one: shows up as overdue', at(-2)),
      task('Gym', at(2, 7), { allDay: false, repeat: 'weekly' }),
      task('Essay draft due', at(5)),
      task('Buy graph paper', null),
    ],
    habits: [
      { id: uid(), name: 'Read 20 min', days: [dayKey(addDays(now, -1)), dayKey(addDays(now, -2))] },
      { id: uid(), name: 'Workout', days: [dayKey(addDays(now, -1))] },
      { id: uid(), name: 'No phone in bed', days: [] },
    ],
    lists: seedLists(),
  }
}

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    // Boards saved before lists existed get the starter lists.
    if (s && Array.isArray(s.tasks) && Array.isArray(s.habits)) return { ...s, lists: Array.isArray(s.lists) ? s.lists : seedLists() }
  } catch {
    // Corrupt or blocked storage: start fresh rather than crash the wallpaper.
  }
  return seed()
}

let state = load()
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

function set(fn: (s: State) => State) {
  state = fn(state)
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked: changes live until reload.
  }
  emit()
}

// Same board open on two screens (or in a browser tab): keep them in step.
addEventListener('storage', (e) => {
  if (e.key === KEY) {
    state = load()
    emit()
  }
})

export const useStore = () =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => {
        subs.delete(cb)
      }
    },
    () => state,
  )

const mapTasks = (fn: (t: Task) => Task) => set((s) => ({ ...s, tasks: s.tasks.map(fn) }))

export function addTask(p: { text: string; due: Date | null; allDay?: boolean; repeat?: Repeat }) {
  const t: Task = {
    id: uid(),
    text: p.text,
    due: p.due?.toISOString() ?? null,
    allDay: p.allDay ?? true,
    repeat: p.repeat ?? 'none',
    done: false,
    doneAt: null,
    createdAt: new Date().toISOString(),
  }
  set((s) => ({ ...s, tasks: [...s.tasks, t] }))
}

/** Done/undone. A repeating task logs a done copy to history and moves itself to the next occurrence. */
export function toggleTask(id: string) {
  const t = state.tasks.find((x) => x.id === id)
  if (!t) return
  const now = new Date()
  if (t.done) return mapTasks((x) => (x.id === id ? { ...x, done: false, doneAt: null } : x))
  if (t.repeat !== 'none' && t.due) {
    const due = new Date(t.due)
    const next = nextDue(due, t.repeat, due > now ? due : now)
    const log: Task = { ...t, id: uid(), repeat: 'none', done: true, doneAt: now.toISOString() }
    return set((s) => ({
      ...s,
      tasks: [...s.tasks.map((x) => (x.id === id ? { ...x, due: next.toISOString() } : x)), log],
    }))
  }
  mapTasks((x) => (x.id === id ? { ...x, done: true, doneAt: now.toISOString() } : x))
}

export const editTask = (id: string, text: string) => mapTasks((x) => (x.id === id ? { ...x, text } : x))
export const deleteTask = (id: string) => set((s) => ({ ...s, tasks: s.tasks.filter((x) => x.id !== id) }))

export const addHabit = (name: string) => set((s) => ({ ...s, habits: [...s.habits, { id: uid(), name, days: [] }] }))
export const renameHabit = (id: string, name: string) =>
  set((s) => ({ ...s, habits: s.habits.map((h) => (h.id === id ? { ...h, name } : h)) }))
export const deleteHabit = (id: string) => set((s) => ({ ...s, habits: s.habits.filter((h) => h.id !== id) }))
export const toggleHabit = (id: string, day: string) =>
  set((s) => ({
    ...s,
    habits: s.habits.map((h) =>
      h.id !== id ? h : { ...h, days: h.days.includes(day) ? h.days.filter((d) => d !== day) : [...h.days, day] },
    ),
  }))

export const togglePlan = (day: string, item: string) =>
  set((s) => {
    const done = s.plan?.[day] ?? []
    return { ...s, plan: { ...s.plan, [day]: done.includes(item) ? done.filter((x) => x !== item) : [...done, item] } }
  })

// ---- lists ------------------------------------------------------------------
const mapList = (id: string, fn: (l: List) => List) =>
  set((s) => ({ ...s, lists: s.lists.map((l) => (l.id === id ? fn(l) : l)) }))

export const addList = () => {
  const l: List = { id: uid(), name: '', items: [item('')] }
  set((s) => ({ ...s, lists: [...s.lists, l] }))
  return l.id
}
export const renameList = (id: string, name: string) => mapList(id, (l) => ({ ...l, name }))
export const deleteList = (id: string) => set((s) => ({ ...s, lists: s.lists.filter((l) => l.id !== id) }))
/** Inserts an empty item after `index` (-1 = top) and returns its id, so the caller can focus it. */
export function addListItem(listId: string, index: number) {
  const it = item('')
  mapList(listId, (l) => ({ ...l, items: [...l.items.slice(0, index + 1), it, ...l.items.slice(index + 1)] }))
  return it.id
}
export const patchListItem = (listId: string, itemId: string, change: Partial<ListItem>) =>
  mapList(listId, (l) => ({ ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, ...change } : i)) }))
export const deleteListItem = (listId: string, itemId: string) =>
  mapList(listId, (l) => ({ ...l, items: l.items.filter((i) => i.id !== itemId) }))

// ---- selectors --------------------------------------------------------------
const byDue = (a: Task, b: Task) => (a.due ?? '').localeCompare(b.due ?? '')

export function buckets(tasks: Task[], now: Date) {
  const today = dayKey(now)
  const open = tasks.filter((t) => !t.done && t.due).sort(byDue)
  return {
    overdue: open.filter((t) => dayKey(t.due!) < today),
    today: open.filter((t) => dayKey(t.due!) === today),
    upcoming: open.filter((t) => dayKey(t.due!) > today),
  }
}

/** Tasks on a given day: open ones due then, plus ones finished that day. */
export const tasksOn = (tasks: Task[], day: string) =>
  tasks
    .filter((t) => (t.done ? t.doneAt && dayKey(t.doneAt) === day : t.due && dayKey(t.due) === day))
    .sort(byDue)

export function streak(h: Habit, now: Date) {
  let d = h.days.includes(dayKey(now)) ? now : addDays(now, -1)
  let n = 0
  while (h.days.includes(dayKey(d))) {
    n++
    d = addDays(d, -1)
  }
  return n
}
