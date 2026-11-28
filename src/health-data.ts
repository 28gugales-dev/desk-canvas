// Apple Health numbers as the iPhone Shortcut (HEALTH.md) writes them, cleaned up for the Health tile.
// Shortcuts may send numbers as text ("7,412") and sleep in hours, minutes or seconds, so everything goes through here.

export type HealthKey = 'steps' | 'active' | 'exercise' | 'sleep' | 'stand' | 'distance' | 'flights' | 'restingHR'
export type Health = Partial<Record<HealthKey, number>> & { updated?: string }

export type Metric = { key: HealthKey; label: string; unit: string; goal?: number; color: string; digits?: number }

// The first four are the rings (outside in); the rest are plain numbers.
export const METRICS: Metric[] = [
  { key: 'steps', label: 'Steps', unit: '', goal: 10000, color: '--c-violet' },
  { key: 'active', label: 'Move', unit: 'kcal', goal: 500, color: '--c-coral' },
  { key: 'exercise', label: 'Exercise', unit: 'min', goal: 30, color: '--c-mint' },
  { key: 'sleep', label: 'Sleep', unit: 'h', goal: 8, color: '--c-blue', digits: 1 },
  { key: 'stand', label: 'Stand', unit: 'h', goal: 12, color: '--c-amber' },
  { key: 'distance', label: 'Distance', unit: 'mi', color: '--c-pink', digits: 1 },
  { key: 'flights', label: 'Flights', unit: '', color: '--c-blue' },
  { key: 'restingHR', label: 'Resting HR', unit: 'bpm', color: '--c-coral' },
]

const toNum = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v !== 'string') return undefined
  const n = parseFloat(v.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? n : undefined
}

export function normalizeHealth(raw: unknown): Health | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const out: Health = {}
  for (const { key } of METRICS) {
    const n = toNum(r[key])
    if (n !== undefined && n >= 0) out[key] = n
  }
  // Sleep comes as a sum of durations: more than a day's worth means minutes, more than a day of minutes means seconds.
  if (out.sleep !== undefined) {
    if (out.sleep > 1440) out.sleep /= 3600
    else if (out.sleep > 24) out.sleep /= 60
  }
  if (typeof r.updated === 'string') out.updated = r.updated
  return Object.keys(out).some((k) => k !== 'updated') ? out : null
}

/** Parses the Shortcut's file. AI-built Shortcuts sometimes write JSON by hand as text, with doubled braces
 *  (`{{ … }}`) and empty values (`"sleep": ,`), so repair those before giving up. */
export function parseHealthText(text: string): Health | null {
  try {
    return normalizeHealth(JSON.parse(text))
  } catch {
    let t = text.trim()
    while (t.startsWith('{{') && t.endsWith('}}')) t = t.slice(1, -1).trim()
    try {
      return normalizeHealth(JSON.parse(t.replace(/:\s*(?=[,}])/g, ': null')))
    } catch {
      return null
    }
  }
}

export const formatMetric = (m: Metric, v: number | undefined) =>
  v === undefined ? '–' : v.toLocaleString(undefined, { maximumFractionDigits: m.digits ?? 0 })
