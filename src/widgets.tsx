import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { parseCapture } from './parse.ts'
import { eventsOn, eventTime, useEvents } from './calendar.ts'
import {
  addDays,
  addHabit,
  addList,
  addListItem,
  addTask,
  buckets,
  dayKey,
  deleteHabit,
  deleteList,
  deleteListItem,
  deleteTask,
  editTask,
  fmt,
  patchListItem,
  renameHabit,
  renameList,
  streak,
  tasksOn,
  timeOf,
  toggleHabit,
  toggleTask,
  useStore,
  type Habit,
  type List,
  type ListItem,
  type Task,
} from './store.ts'

// ---- motion -----------------------------------------------------------------

/** Small 3D tilt toward the cursor plus a sheen that follows it (infra-311's tile hover). */
export const tilt = (max = 2) => ({
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse') return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const dx = (e.clientX - r.left) / r.width - 0.5
    const dy = (e.clientY - r.top) / r.height - 0.5
    el.style.setProperty('--rx', `${(-dy * max).toFixed(2)}deg`)
    el.style.setProperty('--ry', `${(dx * max).toFixed(2)}deg`)
    el.style.setProperty('--mx', `${((dx + 0.5) * 100).toFixed(1)}%`)
    el.style.setProperty('--my', `${((dy + 0.5) * 100).toFixed(1)}%`)
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.setProperty('--rx', '0deg')
    e.currentTarget.style.setProperty('--ry', '0deg')
  },
})

/**
 * A glass tip beside the hovered (or focused) element. It flips at the screen edges and glides between targets.
 * It doesn't follow the cursor: a moving backdrop blur is re-rendered over the video every frame, and stutters.
 */
export function useHoverTip() {
  const [content, setContent] = useState<ReactNode>(null)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const anchor = useRef<DOMRect | null>(null)
  const shown = useRef(false)
  // Leaving a target closes the tip only after a beat, so crossing the gap to the next bar or cell swaps the
  // content instead of flickering it shut and open again.
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const close = () => {
    clearTimeout(closing.current)
    closing.current = setTimeout(() => {
      shown.current = false
      setOpen(false)
    }, 120)
  }

  // Right of the target, top-aligned; flips left and stays on screen. `snap` skips the glide.
  const place = (snap = false) => {
    const el = ref.current
    const r = anchor.current
    if (!el || !r) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const x = r.right + 14 + w > innerWidth - 8 ? r.left - w - 14 : r.right + 14
    const y = Math.min(r.top, innerHeight - h - 8)
    if (snap) el.style.transition = 'none'
    el.style.translate = `${Math.max(8, x)}px ${Math.max(8, y)}px`
    if (snap) {
      void el.offsetWidth
      el.style.transition = ''
    }
  }
  useLayoutEffect(() => place(), [content])

  const show = (target: Element, render: () => ReactNode) => {
    clearTimeout(closing.current)
    anchor.current = target.getBoundingClientRect()
    place(!shown.current) // a fresh tip appears in place; an open one glides to the new target
    shown.current = true
    setContent(render())
    setOpen(true)
  }
  // While a list scrolls under a still cursor, cells keep firing enter: stay shut until it settles.
  const quiet = useRef(0)
  const hide = () => {
    quiet.current = performance.now() + 200
    if (!shown.current) return
    clearTimeout(closing.current)
    shown.current = false
    setOpen(false)
  }
  // One bind for the tip's life (it only touches refs and state setters), so memoized lists can take it.
  const [bind] = useState(() => (render: () => ReactNode) => ({
    onPointerEnter: (e: PointerEvent) => performance.now() > quiet.current && show(e.currentTarget, render),
    onPointerLeave: close,
    onFocus: (e: FocusEvent<Element>) => show(e.currentTarget, render),
    onBlur: close,
  }))

  const node = createPortal(
    <div ref={ref} className={`glass tip${open ? ' on' : ''}`} role="tooltip" aria-hidden={!open}>
      {content}
    </div>,
    document.body,
  )
  return { bind, node, hide }
}

// ---- building blocks --------------------------------------------------------

export function Tile({
  title,
  meta,
  className = '',
  children,
}: {
  title?: string
  meta?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={`tile ${className}`}
      // Size label for the hover frame, like the selection boxes on sohamg.dev.
      onPointerEnter={(e) => (e.currentTarget.dataset.size = `${e.currentTarget.offsetWidth} × ${e.currentTarget.offsetHeight}`)}
    >
      {title && (
        <header className="tile-head">
          <h2>{title}</h2>
          {meta && <span className="kicker">{meta}</span>}
        </header>
      )}
      <div className="tile-body">{children}</div>
    </section>
  )
}

export function AddInput({ placeholder, onAdd }: { placeholder: string; onAdd: (text: string) => void }) {
  const [v, setV] = useState('')
  return (
    <input
      className="add-input"
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && v.trim()) {
          onAdd(v.trim())
          setV('')
        }
      }}
    />
  )
}

const REPEAT_LABEL = { none: '', daily: 'daily', weekly: 'weekly', monthly: 'monthly' }

export function TaskRow({ t, now, showDate }: { t: Task; now: Date; showDate?: boolean }) {
  const overdue = !t.done && t.due && dayKey(t.due) < dayKey(now)
  const time = timeOf(t)
  return (
    <li className={`task${t.done ? ' done' : ''}${overdue ? ' overdue' : ''}`}>
      <input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id)} aria-label={`Done: ${t.text}`} />
      <input className="task-text" value={t.text} onChange={(e) => editTask(t.id, e.target.value)} aria-label="Task" />
      <span className="task-meta">
        {t.repeat !== 'none' && <span title={`Repeats ${t.repeat}`}>↻ {REPEAT_LABEL[t.repeat]}</span>}
        {showDate && t.due && <span>{fmt(t.due, { weekday: 'short', month: 'short', day: 'numeric' })}</span>}
        {time && <span>{time}</span>}
      </span>
      <button type="button" className="x" onClick={() => deleteTask(t.id)} aria-label={`Delete ${t.text}`}>
        ×
      </button>
    </li>
  )
}

// ---- capture ----------------------------------------------------------------

export function Capture() {
  const [v, setV] = useState('')
  const p = v.trim() ? parseCapture(v) : null
  const save = () => {
    if (!p?.text) return
    addTask(p)
    setV('')
  }
  return (
    <div className="capture">
      <span className="capture-icon" aria-hidden>
        ✦
      </span>
      <input
        id="capture"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        placeholder="Remind me friday 3pm to email Mr. Lee about the lab…   ( / )"
        aria-label="Add a reminder in plain words"
        autoComplete="off"
      />
      {p && (
        <div className="capture-preview glass" aria-live="polite">
          <span className="chip strong">{p.text || '…'}</span>
          <span className="chip">
            {p.due
              ? fmt(p.due, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: p.due.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
                  ...(p.allDay ? {} : { hour: 'numeric', minute: '2-digit' }),
                })
              : 'No date · Anytime'}
          </span>
          {p.repeat !== 'none' && <span className="chip">↻ {p.repeat}</span>}
          {p.warning && <span className="chip warn">{p.warning}</span>}
          <span className="kicker enter">↵ add</span>
        </div>
      )}
    </div>
  )
}

// ---- alerts -----------------------------------------------------------------

export function Alerts({ now }: { now: Date }) {
  const { tasks } = useStore()
  const b = buckets(tasks, now)
  const group = (label: string, list: Task[], cls: string, empty: string) => (
    <div className={`alert-group ${cls}`}>
      <div className="kicker">
        {label} <span className="count">{list.length}</span>
      </div>
      {list.length ? (
        <ul className="tasks">
          {list.map((t) => (
            <TaskRow key={t.id} t={t} now={now} showDate={cls !== 'today'} />
          ))}
        </ul>
      ) : (
        <p className="empty">{empty}</p>
      )}
    </div>
  )
  return (
    <div className="alerts">
      {group('Overdue', b.overdue, 'overdue', 'Nothing slipped. Nice.')}
      {group('Today', b.today, 'today', 'Nothing due today.')}
      {group('Upcoming', b.upcoming.slice(0, 5), 'upcoming', 'Nothing scheduled.')}
    </div>
  )
}

// ---- delete with a second click (no confirm(): Plash may not show JS dialogs) ----

function ConfirmX({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className={`x${armed ? ' armed' : ''}`}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
      aria-label={armed ? `Confirm delete ${label}` : `Delete ${label}`}
    >
      {armed ? 'delete?' : '×'}
    </button>
  )
}

// ---- lists ("School work", "Personal", ...) ---------------------------------

export function Lists() {
  const { lists } = useStore()
  const focusId = useRef<string | null>(null)
  const focusRef = (id: string) => (el: HTMLInputElement | null) => {
    if (el && focusId.current === id) {
      el.focus()
      focusId.current = null
    }
  }
  return (
    <div className="lists">
      {lists.map((l: List) => {
        const filled = l.items.filter((i) => i.text)
        return (
          <section key={l.id} className="list">
            <header className="list-head">
              <input
                className="list-name"
                value={l.name}
                placeholder="Untitled list"
                ref={focusRef(l.id)}
                aria-label="List name"
                onChange={(e) => renameList(l.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    focusId.current = addListItem(l.id, -1)
                  }
                }}
              />
              <span className="kicker">
                {filled.filter((i) => i.done).length}/{filled.length}
              </span>
              <ConfirmX label={l.name || 'list'} onConfirm={() => deleteList(l.id)} />
            </header>
            <ul className="tasks">
              {l.items.map((it: ListItem, i) => (
                <li key={it.id} className={`task${it.done ? ' done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={it.done}
                    aria-label={`Done: ${it.text || 'item'}`}
                    onChange={() => patchListItem(l.id, it.id, { done: !it.done })}
                  />
                  <input
                    className="task-text"
                    value={it.text}
                    placeholder="To-do"
                    ref={focusRef(it.id)}
                    aria-label="Item"
                    onChange={(e) => patchListItem(l.id, it.id, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        focusId.current = addListItem(l.id, i)
                      } else if (e.key === 'Backspace' && it.text === '') {
                        e.preventDefault()
                        focusId.current = (l.items[i - 1] ?? l.items[i + 1])?.id ?? l.id
                        deleteListItem(l.id, it.id)
                      }
                    }}
                  />
                  <span />
                  <button
                    type="button"
                    className="x"
                    onClick={() => deleteListItem(l.id, it.id)}
                    aria-label={`Delete ${it.text || 'item'}`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="list-add"
              onClick={() => (focusId.current = addListItem(l.id, l.items.length - 1))}
            >
              + Add item
            </button>
          </section>
        )
      })}
      <button type="button" className="list-new" onClick={() => (focusId.current = addList())}>
        + New list
      </button>
    </div>
  )
}

// ---- habits: a month grid, rows are habits, columns are days ------------------

export function Habits({ now }: { now: Date }) {
  const { habits } = useStore()
  const first = new Date(now.getFullYear(), now.getMonth(), 1)
  const n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const days = Array.from({ length: n }, (_, i) => addDays(first, i))
  const today = dayKey(now)
  const cls = (d: Date) => `${d.getDay() === 1 ? ' wk' : ''}${dayKey(d) === today ? ' now' : ''}`
  return (
    <div className="tracker" style={{ '--n': n } as CSSProperties}>
      <div className="tr-row tr-head">
        <span className="kicker">{fmt(now, { month: 'long' })}</span>
        {days.map((d) => (
          <span key={d.getDate()} className={`tr-day${cls(d)}`}>
            <b>{d.getDate()}</b>
            <i>{fmt(d, { weekday: 'narrow' })}</i>
          </span>
        ))}
        <span className="kicker streak">Streak</span>
      </div>
      {habits.map((h: Habit) => (
        <div key={h.id} className="tr-row">
          <span className="habit-name">
            <input value={h.name} placeholder="Habit" aria-label="Habit name" onChange={(e) => renameHabit(h.id, e.target.value)} />
            <ConfirmX label={h.name || 'habit'} onConfirm={() => deleteHabit(h.id)} />
          </span>
          {days.map((d) => {
            const k = dayKey(d)
            const on = h.days.includes(k)
            return (
              <button
                key={k}
                type="button"
                className={`tr-cell${on ? ' on' : ''}${cls(d)}`}
                disabled={k > today}
                aria-pressed={on}
                aria-label={`${h.name} on ${fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })}`}
                onClick={() => toggleHabit(h.id, k)}
              >
                {on ? '×' : ''}
              </button>
            )
          })}
          <span className="kicker streak">{streak(h, now)}d</span>
        </div>
      ))}
      <div className="tr-add">
        <AddInput placeholder="+ New habit" onAdd={addHabit} />
      </div>
    </div>
  )
}

// ---- reminders grid ---------------------------------------------------------

export function ReminderRows({ now }: { now: Date }) {
  const { tasks } = useStore()
  const b = buckets(tasks, now)
  const list = [...b.overdue, ...b.today, ...b.upcoming].slice(0, 12)
  const today = dayKey(now)
  if (!list.length) return <p className="empty">No reminders. Type one in the box up top.</p>
  return (
    <ul className="reminders">
      {list.map((t) => {
        const k = dayKey(t.due!)
        const state = k < today ? 'overdue' : k === today ? 'today' : 'upcoming'
        const when = state === 'today' ? 'Today' : state === 'overdue' ? 'Overdue' : fmt(t.due!, { weekday: 'long' })
        return (
          <li key={t.id} className={`reminder ${state}`}>
            <div className="reminder-date">
              <b>{fmt(t.due!, { day: 'numeric' })}</b>
              <span className="kicker">{fmt(t.due!, { month: 'short' })}</span>
            </div>
            <div className="reminder-main">
              <p>{t.text}</p>
              <span className="kicker">
                {[when, timeOf(t), t.repeat !== 'none' && `↻ ${t.repeat}`].filter(Boolean).join(' · ')}
              </span>
            </div>
            <input type="checkbox" checked={t.done} onChange={() => toggleTask(t.id)} aria-label={`Done: ${t.text}`} />
          </li>
        )
      })}
    </ul>
  )
}

// ---- day tip (calendar hover) ------------------------------------------------

/** A day's colour: coral if something slipped, violet for today, blue ahead, mint behind. */
export function dayTone(list: Task[], k: string) {
  const today = dayKey(new Date())
  return list.some((t) => !t.done && k < today) ? '--c-coral' : k === today ? '--c-violet' : k > today ? '--c-blue' : '--c-mint'
}

export function DayTip({ day, tasks, habits }: { day: Date; tasks: Task[]; habits: Habit[] }) {
  const k = dayKey(day)
  const list = tasksOn(tasks, k)
  const evs = eventsOn(useEvents(), k)
  const done = list.filter((t) => t.done).length
  const checked = habits.filter((h) => h.days.includes(k))
  const pct = list.length ? (done / list.length) * 100 : 0
  const tone = dayTone(list, k)
  return (
    <div className="day-tip" style={{ '--accent': `var(${tone})` } as CSSProperties}>
      <div className="kicker">{fmt(day, { weekday: 'long' })}</div>
      <div className="day-tip-date">{fmt(day, { month: 'long', day: 'numeric' })}</div>
      {list.length > 0 && (
        <div className="bar" aria-label={`${done} of ${list.length} done`}>
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      {evs.length > 0 && (
        <ul className="tip-events">
          {evs.map((e) => (
            <li key={e.id} style={{ '--ev': e.color } as CSSProperties} title={e.location || undefined}>
              <span className="tip-dot" />
              <span className="tip-text">{e.title}</span>
              <span className="kicker">{eventTime(e)}</span>
            </li>
          ))}
        </ul>
      )}
      {list.length ? (
        <ul>
          {list.map((t) => (
            <li key={t.id} className={t.done ? 'done' : dayKey(t.due ?? k) < dayKey(new Date()) ? 'overdue' : ''}>
              <span className="pip" />
              <span className="tip-text">{t.text}</span>
              <span className="kicker">{timeOf(t) ?? (t.done ? 'done' : 'all day')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nothing planned.</p>
      )}
      {checked.length > 0 && (
        <div className="kicker tip-habits">
          Habits · {checked.map((h) => h.name).join(', ')}
        </div>
      )}
    </div>
  )
}
