import { useState, type CSSProperties, type ReactNode } from 'react'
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
import { eventsOn, eventTime, useEvents, type CalEvent } from './calendar.ts'
import { AddInput, Alerts, Capture, DayTip, Habits, Lists, ReminderRows, TaskRow, Tile, tilt, useHoverTip } from './widgets'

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
      <Tile className="a-lst ink-blue" title="Lists" meta="click anything to edit">
        <Lists />
      </Tile>
      <Tile className="a-pul ink-mint" title="Pulse" meta="this week">
        <Pulse now={now} tasks={tasks} habits={habits} />
      </Tile>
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

export function Month({ now }: { now: Date }) {
  const { tasks, habits } = useStore()
  const allEvents = useEvents()
  const [offset, setOffset] = useState(0)
  const tip = useHoverTip()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const gridStart = startOfWeek(first)
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const weeks = Math.ceil(((first.getDay() + 6) % 7 + daysInMonth) / 7)
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i))
  const today = dayKey(now)

  return (
    <div className="page">
      <ViewHead
        title={fmt(first, { month: 'long' })}
        sub={String(first.getFullYear())}
        nav={(s) => setOffset((o) => (s === 0 ? 0 : o + s))}
      />
      <div className="tile capture-tile">
        <Capture />
      </div>
      <div className="month" style={{ '--weeks': weeks } as CSSProperties}>
        {cells.slice(0, 7).map((d) => (
          <div key={'h' + d.getDay()} className="kicker month-dow">
            {fmt(d, { weekday: 'short' })}
          </div>
        ))}
        {cells.map((d) => {
          const k = dayKey(d)
          const list = tasksOn(tasks, k)
          const evs = eventsOn(allEvents, k)
          const out = d.getMonth() !== first.getMonth()
          return (
            <div
              key={k}
              className={`month-cell${out ? ' out' : ''}${k === today ? ' today' : ''}${k > today ? ' future' : ''}${list.length || evs.length ? ' has' : ''}`}
              tabIndex={0}
              {...tilt(6)}
              {...tip.bind(() => <DayTip day={d} tasks={tasks} habits={habits} />)}
            >
              <span className="month-num">{d.getDate()}</span>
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
