import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  addDays,
  addTask,
  buckets,
  dayKey,
  fmt,
  startOfDay,
  startOfWeek,
  tasksOn,
  timeOf,
  toggleTask,
  useStore,
  type Habit,
  type Task,
} from './store.ts'
import { HealthTile } from './health'
import { PlanTile } from './plan'
import { eventsOn, eventTime, useEvents, type CalEvent } from './calendar.ts'
import { AddInput, Alerts, Capture, DayTip, dayTone, Habits, Lists, ReminderRows, TaskRow, Tile, tilt, useHoverTip } from './widgets'

function EventList({ list }: { list: CalEvent[] }) {
  if (!list.length) return null
  return (
    <ul className="events">
      {list.map((e) => (
        <li key={e.id} className="event" style={{ '--ev': e.color } as CSSProperties} title={e.location || undefined}>
          <span className="event-bar" />
          <span className="event-title">{e.title}</span>
          <span className="kicker">{eventTime(e)}</span>
        </li>
      ))}
    </ul>
  )
}

const nineOn = (d: Date) => {
  const x = startOfDay(d)
  x.setHours(9)
  return x
}

function ViewHead({ title, sub, nav }: { title: string; sub: string; nav?: (step: number | 0) => void }) {
  return (
    <div className="view-head">
      <div>
        <div className="kicker">{sub}</div>
        <h1>{title}</h1>
      </div>
      {nav && (
        <div className="pager">
          <button type="button" onClick={() => nav(-1)} aria-label="Previous">
            ←
          </button>
          <button type="button" onClick={() => nav(0)}>
            Now
          </button>
          <button type="button" onClick={() => nav(1)} aria-label="Next">
            →
          </button>
        </div>
      )}
    </div>
  )
}

// ---- today ------------------------------------------------------------------

/** A month of dated squares: hover one for a card of what is on it, click it to type something in. */
function MiniMonth({ now }: { now: Date }) {
  const { tasks } = useStore()
  const allEvents = useEvents()
  const [offset, setOffset] = useState(0)
  // The last card stays mounted after closing so it can fade out.
  const [card, setCard] = useState<{ day: Date; at: DOMRect; grid: DOMRect } | null>(null)
  const [shown, setShown] = useState(false)
  const placed = useRef(false)
  const ref = useRef<HTMLDivElement>(null)
  // One timer for both opening and closing, so the pointer can cross other squares on its way into the card.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const later = (ms: number, fn: () => void) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(fn, ms)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const blanks = (first.getDay() + 6) % 7
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const days = Array.from({ length }, (_, i) => addDays(first, i))
  const today = dayKey(now)
  const k = card ? dayKey(card.day) : ''
  const list = card ? tasksOn(tasks, k) : []
  const events = card ? eventsOn(allEvents, k) : []
  const done = list.filter((t) => t.done).length

  const typing = () => !!ref.current?.contains(document.activeElement)
  const open = (day: Date, el: Element) => {
    setCard({ day, at: el.getBoundingClientRect(), grid: el.parentElement!.getBoundingClientRect() })
    setShown(true)
  }
  const close = () => {
    clearTimeout(timer.current)
    setShown(false)
  }
  const leave = () => later(250, () => !typing() && setShown(false))
  const step = (s: number) => {
    close()
    setOffset((o) => (s === 0 ? 0 : o + s))
  }
  // Beside the grid, level with the square; flips left and stays on screen.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !card || !shown) {
      placed.current = false
      return
    }
    const right = card.grid.right + 10
    const flip = right + el.offsetWidth > innerWidth - 8
    const x = flip ? card.grid.left - el.offsetWidth - 10 : right
    // Open in place; glide only between squares while already open.
    el.style.transitionProperty = placed.current ? '' : 'none'
    el.style.transformOrigin = flip ? 'top right' : 'top left'
    el.style.translate = `${x}px ${Math.max(8, Math.min(card.at.top - 24, innerHeight - el.offsetHeight - 8))}px`
    if (!placed.current) {
      void el.offsetWidth
      el.style.transitionProperty = ''
    }
    placed.current = true
  })

  return (
    <Tile
      className="a-cal ink-violet"
      title={fmt(first, { month: 'long' })}
      meta={
        <span className="mc-nav">
          <button type="button" onClick={() => step(-1)} aria-label="Previous month">
            ←
          </button>
          <button type="button" onClick={() => step(0)}>
            today
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next month">
            →
          </button>
        </span>
      }
    >
      <div className="mc">
        <div className="mc-grid" style={{ '--rows': Math.ceil((blanks + length) / 7) } as CSSProperties}>
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="kicker">
              {fmt(addDays(startOfWeek(now), i), { weekday: 'narrow' })}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <span key={'b' + i} />
          ))}
          {days.map((d) => {
            const key = dayKey(d)
            const on = tasksOn(tasks, key)
            const count = on.length + eventsOn(allEvents, key).length
            const state = on.some((t) => !t.done && key < today) ? ' overdue' : count ? ' has' : ''
            return (
              <button
                key={key}
                type="button"
                className={`mc-sq${state}${key === today ? ' today' : ''}`}
                aria-expanded={shown && key === k}
                aria-label={`${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} items`}
                onPointerEnter={(e) => {
                  const el = e.currentTarget
                  if (!typing()) later(shown ? 120 : 60, () => open(d, el))
                }}
                onPointerLeave={leave}
                onClick={(e) => {
                  clearTimeout(timer.current)
                  open(d, e.currentTarget)
                  requestAnimationFrame(() => ref.current?.querySelector<HTMLInputElement>('.add-input')?.focus())
                }}
              >
                {d.getDate()}
              </button>
            )
          })}
        </div>
      </div>
      {card &&
        createPortal(
          <div
            ref={ref}
            className={`glass tip day-card${shown ? ' on' : ''}`}
            style={{ '--accent': `var(${dayTone(list, k)})` } as CSSProperties}
            role="dialog"
            aria-label={fmt(card.day, { month: 'long', day: 'numeric' })}
            aria-hidden={!shown}
            tabIndex={-1}
            onPointerEnter={() => clearTimeout(timer.current)}
            onPointerLeave={leave}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              ;(document.activeElement as HTMLElement | null)?.blur()
              close()
            }}
          >
            <div>
              <div className="kicker">{fmt(card.day, { weekday: 'long' })}</div>
              <div className="day-tip-date">{fmt(card.day, { month: 'long', day: 'numeric' })}</div>
              {list.length > 0 && (
                <div className="bar" aria-label={`${done} of ${list.length} done`}>
                  <i style={{ width: `${(done / list.length) * 100}%` }} />
                </div>
              )}
              <EventList list={events} />
              <ul className="tasks">
                {list.map((t) => (
                  <TaskRow key={t.id} t={t} now={now} />
                ))}
              </ul>
              {!list.length && !events.length && <p className="empty">Nothing planned.</p>}
              {/* keyed by day so a half-typed entry never lands on another date */}
              <AddInput key={k} placeholder="+ Add to this day" onAdd={(text) => addTask({ text, due: nineOn(card.day) })} />
            </div>
          </div>,
          document.body,
        )}
    </Tile>
  )
}

function Pulse({ now, tasks, habits }: { now: Date; tasks: Task[]; habits: Habit[] }) {
  const tip = useHoverTip()
  const k = dayKey(now)
  const doneToday = tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === k).length
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(now), i))
  const counts = week.map((d) => {
    const list = tasksOn(tasks, dayKey(d))
    return { d, total: list.length, done: list.filter((t) => t.done).length }
  })
  const max = Math.max(1, ...counts.map((c) => c.total))
  return (
    <div className="pulse">
      <div className="big-num">{doneToday}</div>
      <div className="kicker">done today</div>
      <div className="bars">
        {counts.map(({ d, total, done }) => (
          <div
            key={d.toISOString()}
            className={`bar-col${dayKey(d) === k ? ' now' : ''}`}
            tabIndex={0}
            {...tip.bind(() => <DayTip day={d} tasks={tasks} habits={habits} />)}
          >
            <div className="bar-track" style={{ '--h': `${(total / max) * 100}%` } as CSSProperties}>
              <i style={{ height: total ? `${(done / total) * 100}%` : 0 }} />
            </div>
            <span className="kicker">{fmt(d, { weekday: 'narrow' })}</span>
          </div>
        ))}
      </div>
      {tip.node}
    </div>
  )
}

export function Today({ now }: { now: Date }) {
  const { tasks, habits } = useStore()
  const b = buckets(tasks, now)
  const k = dayKey(now)
  const doneToday = tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === k)
  const anytime = tasks.filter((t) => !t.done && !t.due)
  const events = eventsOn(useEvents(), k)
  return (
    <div className="bento today-bento">
      <Tile className="a-cap capture-tile">
        <Capture />
      </Tile>
      {/* Two shared rows: Today and Lists on top (natural height), Reminders and Pulse below, filling what is
          left, so each pair lines up. Health sits above Alerts on the right. */}
      <Tile className="a-tod ink-violet" title="Today" meta={`${doneToday.length}/${b.today.length + doneToday.length} done`}>
        <EventList list={events} />
        <ul className="tasks">
          {[...b.today, ...doneToday].map((t) => (
            <TaskRow key={t.id} t={t} now={now} />
          ))}
        </ul>
        <AddInput placeholder="+ Add for today" onAdd={(text) => addTask({ text, due: nineOn(now) })} />
        {anytime.length > 0 && (
          <>
            <div className="kicker sub">Anytime</div>
            <ul className="tasks">
              {anytime.map((t) => (
                <TaskRow key={t.id} t={t} now={now} />
              ))}
            </ul>
          </>
        )}
      </Tile>
      <Tile className="a-rem ink-amber" title="Reminders" meta="next up">
        <ReminderRows now={now} />
      </Tile>
      <MiniMonth now={now} />
      <Tile className="a-lst ink-blue" title="Lists" meta="click anything to edit">
        <Lists />
      </Tile>
      <Tile className="a-pul ink-mint" title="Pulse" meta="this week">
        <Pulse now={now} tasks={tasks} habits={habits} />
      </Tile>
      <PlanTile now={now} className="a-pln" />
      <HealthTile now={now} className="a-hlt" />
      <Tile className="a-alr ink-coral" title="Alerts" meta={b.overdue.length ? `${b.overdue.length} overdue` : 'all clear'}>
        <Alerts now={now} />
      </Tile>
      <Tile className="a-hab ink-pink" title="Habits" meta="× = done">
        <Habits now={now} />
      </Tile>
    </div>
  )
}

// ---- week -------------------------------------------------------------------

export function Week({ now }: { now: Date }) {
  const { tasks } = useStore()
  const allEvents = useEvents()
  const [offset, setOffset] = useState(0)
  const start = addDays(startOfWeek(now), offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const range = `${fmt(days[0], { month: 'short', day: 'numeric' })} – ${fmt(days[6], { month: 'short', day: 'numeric' })}`
  return (
    <div className="page">
      <ViewHead
        title={offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : range}
        sub={range}
        nav={(s) => setOffset((o) => (s === 0 ? 0 : o + s))}
      />
      <div className="tile capture-tile">
        <Capture />
      </div>
      <div className="week">
        {days.map((d) => {
          const k = dayKey(d)
          const list = tasksOn(tasks, k)
          return (
            <section key={k} className={`week-col tile${k === dayKey(now) ? ' today' : ''}`}>
              <div className="kicker">{fmt(d, { weekday: 'short' })}</div>
              <div className="week-num">{fmt(d, { day: 'numeric' })}</div>
              <EventList list={eventsOn(allEvents, k)} />
              <ul className="tasks">
                {list.map((t) => (
                  <TaskRow key={t.id} t={t} now={now} />
                ))}
              </ul>
              <AddInput placeholder="+ Add" onAdd={(text) => addTask({ text, due: nineOn(d) })} />
            </section>
          )
        })}
      </div>
    </div>
  )
}

// ---- month ------------------------------------------------------------------

// The ~600 day cells, memoized: scrolling across a month changes only the title and one dimming rule,
// so a fast multi-notch scroll never re-renders the grid mid-glide.
const MonthGrid = memo(function MonthGrid({
  cells,
  today,
  tasks,
  habits,
  events: allEvents,
  bind,
}: {
  cells: Date[]
  today: string
  tasks: Task[]
  habits: Habit[]
  events: CalEvent[]
  bind: ReturnType<typeof useHoverTip>['bind']
}) {
  return (
    <>
      {cells.map((d) => {
        const k = dayKey(d)
        const list = tasksOn(tasks, k)
        const evs = eventsOn(allEvents, k)
        return (
          <div
            key={k}
            data-day={k}
            data-m={d.getFullYear() * 12 + d.getMonth()}
            className={`month-cell${k === today ? ' today' : ''}${k > today ? ' future' : ''}${list.length || evs.length ? ' has' : ''}`}
            tabIndex={0}
            {...tilt(6)}
            {...bind(() => <DayTip day={d} tasks={tasks} habits={habits} />)}
          >
            <span className="month-num">{d.getDate() === 1 ? fmt(d, { month: 'short', day: 'numeric' }) : d.getDate()}</span>
            <div className="chips">
              {evs.slice(0, 3).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className="chip event-chip"
                  tabIndex={-1}
                  style={{ '--ev': e.color } as CSSProperties}
                  title={e.location || undefined}
                >
                  <b>{eventTime(e)}</b> {e.title}
                </button>
              ))}
              {list.slice(0, Math.max(0, 3 - evs.length)).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`chip${t.done ? ' done' : k < today ? ' overdue' : ''}`}
                  onClick={() => toggleTask(t.id)}
                  title={t.done ? 'Mark not done' : 'Mark done'}
                >
                  {timeOf(t) && <b>{timeOf(t)}</b>} {t.text}
                </button>
              ))}
              {evs.length + list.length > 3 && <span className="kicker more">+{evs.length + list.length - 3} more</span>}
            </div>
          </div>
        )
      })}
    </>
  )
})

// Months either side of today that the Month view lays out as one scroll of weeks.
const MONTHS_BACK = 6
const MONTHS_AHEAD = 12

export function Month({ now }: { now: Date }) {
  const { tasks, habits } = useStore()
  const allEvents = useEvents()
  const tip = useHoverTip()
  const scroller = useRef<HTMLDivElement>(null)
  const today = dayKey(now)
  const home = new Date(now.getFullYear(), now.getMonth(), 1)
  const [focus, setFocus] = useState(home) // the month in the middle of the view: title and dimming follow it
  const gridStart = startOfWeek(new Date(home.getFullYear(), home.getMonth() - MONTHS_BACK, 1))
  const last = new Date(home.getFullYear(), home.getMonth() + MONTHS_AHEAD + 1, 0)
  const weeks = Math.ceil((last.getTime() - gridStart.getTime()) / 864e5 / 7 + 1)
  const startKey = dayKey(gridStart)
  const cells = useMemo(
    () => Array.from({ length: weeks * 7 }, (_, i) => addDays(new Date(startKey + 'T00:00'), i)),
    [startKey, weeks],
  )
  const quietTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Eased scrolling, like the canvas zoom: the wheel and the arrows move a goal and the view glides toward it.
  // A mouse wheel steps ~100 px a tick; gliding hides the steps. Our own float position, since scrollTop rounds.
  const anim = useRef({ goal: 0, pos: 0, raf: 0 })
  const glide = (top: number) => {
    const el = scroller.current
    if (!el) return
    const a = anim.current
    a.goal = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, top))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.scrollTop = a.goal
      return
    }
    if (a.raf) return
    a.pos = el.scrollTop
    const step = () => {
      const d = a.goal - a.pos
      if (Math.abs(d) < 0.5) {
        el.scrollTop = a.goal
        a.raf = 0
        return
      }
      a.pos += d * 0.16 // settles in about 300 ms
      el.scrollTop = a.pos
      a.raf = requestAnimationFrame(step)
    }
    a.raf = requestAnimationFrame(step)
  }
  const scrollTo = (month: Date, smooth: boolean) => {
    const el = scroller.current
    const cell = el?.querySelector<HTMLElement>(`[data-day="${dayKey(month)}"]`)
    if (!el || !cell) return
    if (smooth) glide(cell.offsetTop)
    else el.scrollTop = cell.offsetTop
  }
  useLayoutEffect(() => scrollTo(home, false), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const a = anim.current
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return // pinch zoom stays the browser's
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1 // lines or pages to pixels
      glide((a.raf ? a.goal : el.scrollTop) + e.deltaY * unit)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      cancelAnimationFrame(a.raf)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    tip.hide()
    const el = scroller.current
    // No hover while the weeks move: cells passing under the cursor would each pop, lift and tilt.
    el?.classList.add('scrolling')
    clearTimeout(quietTimer.current)
    quietTimer.current = setTimeout(() => el?.classList.remove('scrolling'), 160)
    const rows = el?.children
    if (!el || !rows || rows.length < 8) return
    const rowH = (rows[7] as HTMLElement).offsetTop - (rows[0] as HTMLElement).offsetTop
    const row = Math.floor((el.scrollTop + el.clientHeight / 2) / rowH)
    const mid = addDays(gridStart, row * 7 + 3)
    if (mid.getMonth() !== focus.getMonth() || mid.getFullYear() !== focus.getFullYear())
      setFocus(new Date(mid.getFullYear(), mid.getMonth(), 1))
  }

  return (
    <div className="page">
      <ViewHead
        title={fmt(focus, { month: 'long' })}
        sub={String(focus.getFullYear())}
        nav={(s) => scrollTo(s === 0 ? home : new Date(focus.getFullYear(), focus.getMonth() + s, 1), true)}
      />
      <div className="tile capture-tile">
        <Capture />
      </div>
      <div className="month-dows">
        {cells.slice(0, 7).map((d) => (
          <div key={'h' + d.getDay()} className="kicker month-dow">
            {fmt(d, { weekday: 'short' })}
          </div>
        ))}
      </div>
      <style>{`.month-cell:not([data-m="${focus.getFullYear() * 12 + focus.getMonth()}"]):not(:hover) { opacity: 0.35 }`}</style>
      <div className="month-wrap">
        <div className="month" ref={scroller} onScroll={onScroll}>
          <MonthGrid cells={cells} today={today} tasks={tasks} habits={habits} events={allEvents} bind={tip.bind} />
        </div>
      </div>
      {tip.node}
    </div>
  )
}

// ---- history ----------------------------------------------------------------

export function History({ now }: { now: Date }) {
  const { tasks, habits } = useStore()
  const tip = useHoverTip()
  const { overdue } = buckets(tasks, now)
  const WEEKS = 20
  const heatStart = addDays(startOfWeek(now), -(WEEKS - 1) * 7)
  const heat = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(heatStart, i))
  const score = (k: string) =>
    tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === k).length +
    habits.filter((h) => h.days.includes(k)).length

  const log: { day: Date; items: ReactNode[] }[] = []
  for (let i = 0; i < 60; i++) {
    const d = addDays(now, -i)
    const k = dayKey(d)
    const done = tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === k)
    const hs = habits.filter((h) => h.days.includes(k))
    if (!done.length && !hs.length) continue
    log.push({
      day: d,
      items: [
        ...done.map((t) => (
          <li key={t.id} className="task done">
            <input type="checkbox" checked onChange={() => toggleTask(t.id)} aria-label={`Undo ${t.text}`} />
            <span className="task-text">{t.text}</span>
            <span className="task-meta">{fmt(t.doneAt!, { hour: 'numeric', minute: '2-digit' })}</span>
          </li>
        )),
        ...hs.map((h) => (
          <li key={h.id} className="task habit-log">
            <span className="pip" />
            <span className="task-text">{h.name}</span>
            <span className="task-meta">habit</span>
          </li>
        )),
      ],
    })
  }

  return (
    <div className="page">
      <ViewHead title="History" sub="What got done" />
      <div className="bento">
        <Tile className="span-8 ink-violet" title="Activity" meta={`last ${WEEKS} weeks`}>
          <div className="heat">
            {heat.map((d) => {
              const k = dayKey(d)
              const s = score(k)
              return (
                <div
                  key={k}
                  className={`heat-cell${d > now ? ' future' : ''}`}
                  data-level={Math.min(4, s)}
                  tabIndex={d > now ? -1 : 0}
                  {...(d > now ? {} : tip.bind(() => <DayTip day={d} tasks={tasks} habits={habits} />))}
                />
              )
            })}
          </div>
        </Tile>
        <Tile className="span-4 ink-coral" title="Missed" meta={`${overdue.length} open`}>
          {overdue.length ? (
            <ul className="tasks">
              {overdue.map((t) => (
                <TaskRow key={t.id} t={t} now={now} showDate />
              ))}
            </ul>
          ) : (
            <p className="empty">Nothing missed.</p>
          )}
        </Tile>
        <Tile className="span-12 ink-mint" title="Log">
          {log.length ? (
            <div className="log">
              {log.map(({ day, items }) => (
                <div key={day.toISOString()} className="log-day">
                  <div className="kicker">
                    {dayKey(day) === dayKey(now)
                      ? 'Today'
                      : fmt(day, { weekday: 'long', month: 'short', day: 'numeric' })}
                  </div>
                  <ul className="tasks">{items}</ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty">Finish something and it lands here.</p>
          )}
        </Tile>
      </div>
      {tip.node}
    </div>
  )
}
