// Health tile: Apple Health numbers from /health.json (see HEALTH.md), as activity rings plus a column of numbers,
// with a Week tab that charts any metric from the days this board has seen.
import { useEffect, useState, type CSSProperties } from 'react'
import { METRICS, formatMetric, parseHealthText, type Health, type HealthKey, type Metric } from './health-data'
import { addDays, dayKey, fmt, startOfDay } from './store'
import { Tile, useHoverTip } from './widgets'

const HISTORY = 'desk-canvas:health'
const RINGS = METRICS.slice(0, 4)

const loadHistory = (): Record<string, Health> => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** Polls the Shortcut's file every 5 minutes and keeps one snapshot per day, so the Week tab has a history. */
function useHealth() {
  const [history, setHistory] = useState(loadHistory)
  useEffect(() => {
    const pull = () =>
      fetch('/health.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.text() : ''))
        .then((text) => {
          const h = parseHealthText(text)
          if (!h) return
          const when = h.updated ? new Date(h.updated) : new Date()
          const k = dayKey(Number.isNaN(when.getTime()) ? new Date() : when)
          setHistory((prev) => {
            const keep = Object.keys(prev).sort().slice(-59) // about two months is plenty for the week chart
            const next = Object.fromEntries(keep.map((d) => [d, prev[d]]))
            next[k] = h
            try {
              localStorage.setItem(HISTORY, JSON.stringify(next))
            } catch {
              /* storage full or blocked: the tile still shows today */
            }
            return next
          })
        })
        .catch(() => {})
    pull()
    const id = setInterval(pull, 5 * 60_000)
    return () => clearInterval(id)
  }, [])
  return history
}

const pctOf = (m: Metric, v?: number) => (m.goal && v ? Math.min(1, v / m.goal) : 0)

function Rings({ h, onPick }: { h: Health; onPick: (k: HealthKey) => void }) {
  const tip = useHoverTip()
  return (
    <div className="rings">
      <svg viewBox="0 0 120 120" aria-label="Activity rings">
        {RINGS.map((m, i) => {
          const r = 54 - i * 11
          const v = h[m.key]
          return (
            <g
              key={m.key}
              className="ring"
              style={{ '--accent': `var(${m.color})` } as CSSProperties}
              tabIndex={0}
              role="button"
              aria-label={`${m.label}: ${formatMetric(m, v)} of ${m.goal}`}
              onClick={() => onPick(m.key)}
              {...tip.bind(() => <RingTip m={m} v={v} />)}
            >
              <circle className="ring-track" cx="60" cy="60" r={r} />
              <circle
                className="ring-fill"
                cx="60"
                cy="60"
                r={r}
                pathLength={100}
                strokeDasharray={`${pctOf(m, v) * 100} 100`}
              />
            </g>
          )
        })}
      </svg>
      <div className="rings-center">
        <b>{Math.round((RINGS.reduce((s, m) => s + pctOf(m, h[m.key]), 0) / RINGS.length) * 100)}%</b>
        <span className="kicker">of goals</span>
      </div>
      {tip.node}
    </div>
  )
}

function RingTip({ m, v }: { m: Metric; v?: number }) {
  return (
    <div className="day-tip" style={{ '--accent': `var(${m.color})` } as CSSProperties}>
      <div className="kicker">{m.label}</div>
      <div className="day-tip-date">
        {formatMetric(m, v)} <small>/ {m.goal?.toLocaleString()} {m.unit}</small>
      </div>
      <div className="bar">
        <i style={{ width: `${pctOf(m, v) * 100}%` }} />
      </div>
      <div className="kicker">{Math.round(pctOf(m, v) * 100)}% of goal · click for the week</div>
    </div>
  )
}

function Week({ history, metric, now }: { history: Record<string, Health>; metric: Metric; now: Date }) {
  const tip = useHoverTip()
  const days = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i - 6))
  const vals = days.map((d) => history[dayKey(d)]?.[metric.key])
  const max = Math.max(metric.goal ?? 0, ...vals.map((v) => v ?? 0), 1)
  return (
    <div className="bars health-bars" style={{ '--accent': `var(${metric.color})` } as CSSProperties}>
      {days.map((d, i) => (
        <div
          key={dayKey(d)}
          className={`bar-col${i === 6 ? ' now' : ''}`}
          tabIndex={0}
          {...tip.bind(() => (
            <div className="day-tip" style={{ '--accent': `var(${metric.color})` } as CSSProperties}>
              <div className="kicker">{fmt(d, { weekday: 'long' })}</div>
              <div className="day-tip-date">
                {formatMetric(metric, vals[i])} <small>{metric.unit}</small>
              </div>
              <div className="kicker">{vals[i] === undefined ? 'no data that day' : metric.label}</div>
            </div>
          ))}
        >
          <div className="bar-track" style={{ '--h': `${((vals[i] ?? 0) / max) * 100}%` } as CSSProperties}>
            <i style={{ height: '100%' }} />
          </div>
          <span className="kicker">{fmt(d, { weekday: 'narrow' })}</span>
        </div>
      ))}
      {tip.node}
    </div>
  )
}

export function HealthTile({ now, className = '' }: { now: Date; className?: string }) {
  const history = useHealth()
  const [tab, setTab] = useState<'today' | 'week'>('today')
  const [pick, setPick] = useState<HealthKey>('steps')
  const latest = Object.keys(history).sort().at(-1)
  const today = history[dayKey(now)]
  const metric = METRICS.find((m) => m.key === pick) ?? METRICS[0]
  const show = (k: HealthKey) => {
    setPick(k)
    setTab('week')
  }
  const updated = today?.updated ? new Date(today.updated) : null

  return (
    <Tile
      className={`health ${className}`}
      title="Health"
      meta={updated && !Number.isNaN(updated.getTime()) ? `synced ${fmt(updated, { hour: 'numeric', minute: '2-digit' })}` : 'apple health'}
    >
      {!latest ? (
        <div className="health-empty">
          <p>Waiting for your iPhone.</p>
          <span className="kicker">Set up the Shortcut in HEALTH.md</span>
        </div>
      ) : (
        <>
          <div className="health-tabs" role="tablist">
            {(['today', 'week'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
            {tab === 'week' && <span className="kicker">{metric.label}</span>}
          </div>
          {tab === 'today' ? (
            <div className="health-today">
              <Rings h={today ?? {}} onPick={show} />
              <ul className="kpis">
                {METRICS.map((m) => (
                  <li key={m.key} style={{ '--accent': `var(${m.color})` } as CSSProperties}>
                    <button onClick={() => show(m.key)} aria-label={`${m.label}: show the week`}>
                      <span className="kicker">{m.label}</span>
                      <b>
                        {formatMetric(m, today?.[m.key])}
                        {m.unit && <small> {m.unit}</small>}
                      </b>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div className="metric-chips">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    className={m.key === pick ? 'on' : ''}
                    style={{ '--accent': `var(${m.color})` } as CSSProperties}
                    onClick={() => setPick(m.key)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <Week history={history} metric={metric} now={now} />
            </>
          )}
        </>
      )}
    </Tile>
  )
}
