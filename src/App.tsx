import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import Canvas from './canvas'
import { fmt, useNow } from './store.ts'
import { History, Month, Today, Week } from './views'
import { useWallpapers, wallUrl } from './wallpapers.ts'

const VIEWS = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'history', label: 'History' },
] as const
type View = (typeof VIEWS)[number]['id']
const VIEW_KEY = 'desk-canvas:view'

function initialView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (VIEWS.some((x) => x.id === v)) return v as View
  } catch {
    // fall through
  }
  return 'today'
}

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/** A saved preference mirrored onto <html data-*> so CSS can react; index.html applies it before paint. */
function usePref(key: string, attr: string, fallback: string) {
  const [value, setValue] = useState(() => document.documentElement.dataset[attr] ?? fallback)
  const show = (next: string) => {
    if (next) document.documentElement.dataset[attr] = next
    else delete document.documentElement.dataset[attr]
    setValue(next)
  }
  // Changed by the board on another screen.
  useEffect(() => {
    const sync = (e: StorageEvent) => e.key === key && show(e.newValue ?? fallback)
    addEventListener('storage', sync)
    return () => removeEventListener('storage', sync)
  })
  const set = (next: string) => {
    show(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // not saved, still switches
    }
  }
  return [value, set] as const
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Behind everything: a looping video wallpaper if one is picked, else the grey drifting light. */
function Backdrop({ wall, live }: { wall: string; live: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = video.current
    if (!v) return
    // Also pauses while the page is hidden (desktop fully covered), so the video costs nothing then.
    const sync = () =>
      live && !reducedMotion() && document.visibilityState === 'visible' ? void v.play().catch(() => {}) : v.pause()
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [live, wall])
  return (
    <div className="aurora" aria-hidden="true">
      {wall ? (
        <video key={wall} ref={video} className="wall" src={wallUrl(wall)} loop muted playsInline preload="auto" />
      ) : (
        <>
          <i />
          <i />
          <i />
          <i />
          <i />
        </>
      )}
    </div>
  )
}

function WallPicker({ wall, setWall }: { wall: string; setWall: (w: string) => void }) {
  const [open, setOpen] = useState(false)
  const wallpapers = useWallpapers() ?? []
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false)
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="wall-picker" ref={root}>
      <button type="button" className="theme-toggle" aria-label="Choose background" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <path d="M3.5 16l5-5 4 4 3-3 5 5" />
          <circle cx="15.5" cy="9" r="1.4" />
        </svg>
      </button>
      {open && (
        <div className="glass wall-menu" role="dialog" aria-label="Background">
          <div className="kicker">Background</div>
          <div className="wall-grid">
            <button type="button" className={`wall-opt${wall ? '' : ' on'}`} onClick={() => setWall('')}>
              <span className="wall-thumb grey" />
              <span>Grey</span>
            </button>
            {wallpapers.map((w) => (
              <button key={w.file} type="button" className={`wall-opt${wall === w.file ? ' on' : ''}`} onClick={() => setWall(w.file)}>
                {/* First frame as the thumbnail; plays while hovered. */}
                <video
                  className="wall-thumb"
                  src={`${wallUrl(w.file)}#t=1.5`}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  onPointerEnter={(e) => void e.currentTarget.play().catch(() => {})}
                  onPointerLeave={(e) => e.currentTarget.pause()}
                />
                <span>{w.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function IconButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="theme-toggle" onClick={onClick} aria-label={label} aria-pressed={pressed}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {children}
      </svg>
    </button>
  )
}

export default function App() {
  const now = useNow()
  const [theme, setTheme] = usePref('desk-canvas:theme', 'theme', 'dark')
  const [bg, setBg] = usePref('desk-canvas:bg', 'bg', 'live')
  const [wall, setWall] = usePref('desk-canvas:wall', 'wall', '')
  const live = bg !== 'still'
  const wallpapers = useWallpapers()
  // A saved wallpaper that no longer exists (renamed or removed) falls back to grey, once the list has loaded.
  useEffect(() => {
    if (wall && wallpapers && !wallpapers.some((w) => w.file === wall)) setWall('')
  })
  const [view, setViewState] = useState<View>(initialView)

  const setView = (v: View) => {
    if (v === view) return
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // not saved, still switches
    }
    // Cross-fade between pages where the browser supports it (Safari 18+, Chrome).
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      document.startViewTransition(() => flushSync(() => setViewState(v)))
    else setViewState(v)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      const n = Number(e.key)
      if (n >= 1 && n <= VIEWS.length) setView(VIEWS[n - 1].id)
      else if (e.key === '/') {
        const c = document.getElementById('capture')
        if (c) {
          e.preventDefault()
          c.focus()
        }
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  return (
    <div className={`shell view-${view}`}>
      <Backdrop wall={wall} live={live} />
      <header className="masthead">
        <div className="kicker">
          {fmt(now, { month: 'long', day: 'numeric' })} · {fmt(now, { hour: 'numeric', minute: '2-digit' })}
        </div>
        <div className="day">{fmt(now, { weekday: 'long' })}</div>
        <div className="tools">
          {/* Views and controls share one bare row: no frames, the open view in violet. */}
          <nav className="views" aria-label="Views">
            {VIEWS.map((v, i) => (
              <button
                key={v.id}
                type="button"
                aria-current={v.id === view ? 'page' : undefined}
                onClick={() => setView(v.id)}
                title={`${v.label} (${i + 1})`}
              >
                <span className="num">{String(i + 1).padStart(2, '0')}</span>
                {v.label}
              </button>
            ))}
          </nav>
          <WallPicker wall={wall} setWall={setWall} />
          {/* Live or still: still freezes the background, which saves battery on a laptop. */}
          <IconButton label={live ? 'Pause background' : 'Play background'} pressed={live} onClick={() => setBg(live ? 'still' : 'live')}>
            {live ? <path d="M9 6.5v11M15 6.5v11" /> : <path d="M3 13c2.5-4 5.5-4 8 0s5.5 4 8 0M3 8.5c2.5-4 5.5-4 8 0s5.5 4 8 0" />}
          </IconButton>
          {/* sohamg.dev's sun and moon. */}
          <IconButton label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? (
              <>
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
              </>
            ) : (
              <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2z" />
            )}
          </IconButton>
        </div>
      </header>
      <main className="main">
        {view === 'today' && <Today now={now} />}
        {view === 'week' && <Week now={now} />}
        {view === 'month' && <Month now={now} />}
        {view === 'canvas' && <Canvas />}
        {view === 'history' && <History now={now} />}
      </main>
    </div>
  )
}
