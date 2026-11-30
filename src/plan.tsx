import { useEffect, useState } from 'react'
import { dayKey, togglePlan, useStore } from './store'
import { Tile, useHoverTip } from './widgets'

type Step = { text: string; time?: string; how?: string } // how: shown on hover
// public/plan.json (gitignored: it is personal). days[0] is Sunday's block, as in Date.getDay().
type Plan = { title?: string; link?: string; days?: (Step | null)[]; daily: Step[]; note?: string }

const isPlan = (p: unknown): p is Plan => !!p && Array.isArray((p as Plan).daily)

export function PlanTile({ now, className = '' }: { now: Date; className?: string }) {
  const [plan, setPlan] = useState<Plan | null>(null)
  const { plan: ticks } = useStore()
  const tip = useHoverTip()
  useEffect(() => {
    fetch('/plan.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => isPlan(p) && setPlan(p))
      .catch(() => {}) // No plan file: no tile.
  }, [])
  if (!plan) return null
  const day = dayKey(now)
  const block = plan.days?.[now.getDay()]
  const steps = block ? [block, ...plan.daily] : plan.daily
  const done = ticks?.[day] ?? []
  return (
    <Tile className={`${className} ink-violet`} title={plan.title ?? 'Plan'} meta={`${steps.filter((s) => done.includes(s.text)).length}/${steps.length} today`}>
      <ul className="tasks plan">
        {steps.map((s, i) => (
          <li
            key={s.text}
            className={`task${done.includes(s.text) ? ' done' : ''}`}
            {...(s.how ? tip.bind(() => (
              <div className="day-tip plan-tip">
                <div className="kicker">{i === 0 && block ? "Today's block" : 'Every day'}{s.time ? ` · ${s.time}` : ''}</div>
                <div className="day-tip-date">{s.text}</div>
                <p>{s.how}</p>
              </div>
            )) : {})}
          >
            <input type="checkbox" checked={done.includes(s.text)} onChange={() => togglePlan(day, s.text)} aria-label={`Done: ${s.text}`} />
            <span className="task-text">
              {i === 0 && block && <b className="kicker">Today's block</b>}
              {s.text}
            </span>
            {s.time && <span className="task-meta">{s.time}</span>}
          </li>
        ))}
      </ul>
      {tip.node}
      {plan.note && <p className="plan-note">{plan.note}</p>}
      {plan.link && (
        <a className="plan-link kicker" href={plan.link} target="_blank" rel="noreferrer">
          Open plan ↗
        </a>
      )}
    </Tile>
  )
}
