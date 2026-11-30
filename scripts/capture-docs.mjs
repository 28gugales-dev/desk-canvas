// Regenerates the README screenshots and demo GIF in docs/ from the published board, using headless Chrome with
// demo data. It runs in a throwaway Chrome profile, and Health, Calendar and the wallpaper are mocked, so your own
// board, health and calendar data never appear. The wallpaper is an abstract gradient made by ffmpeg.
//
//   pnpm install:wallpaper && pnpm capture-docs      (needs Google Chrome and ffmpeg)
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const BOARD = process.env.BOARD_URL ?? 'http://localhost:4747/'
const W = 1728 // a 16-inch MacBook Pro's default resolution
const H = 1117
const OUT = fileURLToPath(new URL('../docs/', import.meta.url)) // not .pathname: it keeps %20 for spaces
const tmp = mkdtempSync(join(tmpdir(), 'desk-canvas-docs-'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync(OUT, { recursive: true })

// ---- an abstract, copyright-free live wallpaper ----------------------------------------------------------------
const wallFile = join(tmp, 'demo.mp4')
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y', '-f', 'lavfi',
  '-i', 'gradients=s=1280x720:c0=0x1b1340:c1=0x6c4bd8:c2=0x0f3b57:c3=0xd2604f:c4=0x241a2e:n=5:speed=0.012:d=20:r=30',
  '-vf', 'gblur=sigma=30', '-c:v', 'libx264', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', wallFile,
])
const wallBytes = readFileSync(wallFile)

// ---- demo board, injected before the app loads (runs in the page, so it can't use anything from this file) ------
function demo() {
  if (localStorage.getItem('desk-canvas:data')) return
  const pad = (n) => String(n).padStart(2, '0')
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const day = (n, h = 9, m = 0) => {
    const d = new Date()
    d.setHours(h, m, 0, 0)
    d.setDate(d.getDate() + n)
    return d
  }
  let n = 0
  const id = () => `demo-${++n}`
  const now = new Date()
  const task = (text, due, extra = {}) => ({
    id: id(), text, due: due ? due.toISOString() : null, allDay: true, repeat: 'none',
    done: false, doneAt: null, createdAt: day(-20).toISOString(), ...extra,
  })
  const timed = { allDay: false }
  const tasks = [
    task('Physics problem set', day(0, 16), timed),
    task('Finish lab write-up', day(0)),
    task('Reply to club emails', day(0, 18), timed),
    task('Morning run', day(0, 7), { ...timed, done: true, doneAt: day(0, 7, 40).toISOString() }),
    task('Return library books', day(-2)),
    task('Gym', day(1, 7), { ...timed, repeat: 'weekly' }),
    task('Essay draft due', day(3)),
    task('Dentist', day(6, 14, 30), timed),
    task('Calc quiz', day(9)),
    task('Buy graph paper', null),
    task('Plan the weekend trip', null),
  ]
  // A few weeks of finished work, for Pulse and History.
  for (let d = 1; d <= 24; d++) {
    for (let i = 0; i < ((d * 7) % 4) + 1; i++) {
      tasks.push(task(['Readings', 'Practice set', 'Flashcards', 'Groceries'][i], day(-d), { done: true, doneAt: day(-d, 20).toISOString() }))
    }
  }
  const days = (every) => Array.from({ length: now.getDate() - 1 }, (_, i) => day(-(i + 1))).filter((_, i) => every(i)).map(key)
  const habits = [
    { id: id(), name: 'Read 20 min', days: days((i) => i % 5 !== 3) },
    { id: id(), name: 'Workout', days: days((i) => i % 2 === 0) },
    { id: id(), name: 'Drink water', days: days((i) => i % 7 !== 6) },
    { id: id(), name: 'No phone in bed', days: days((i) => i % 3 === 0) },
  ]
  const item = (text, done = false) => ({ id: id(), text, done })
  const lists = [
    { id: id(), name: 'School work', items: [item('Physics problem set'), item('Read ch. 7'), item('Email Mr. Lee', true)] },
    { id: id(), name: 'Personal', items: [item('Call grandma'), item('Clean desk'), item('Renew passport')] },
  ]
  localStorage.setItem('desk-canvas:data', JSON.stringify({ tasks, habits, lists }))

  // Health: a week of history (the tile keeps one snapshot per day).
  const health = {}
  for (let d = 6; d >= 1; d--) {
    health[key(day(-d))] = { steps: 6000 + ((d * 1931) % 6000), active: 300 + ((d * 97) % 300), exercise: 18 + ((d * 13) % 30), stand: 9 + (d % 4), sleep: 6.4 + (d % 3) * 0.6, distance: 2.8 + (d % 4) * 0.7, flights: 6 + d, restingHR: 56 + (d % 4) }
  }
  localStorage.setItem('desk-canvas:health', JSON.stringify(health))

  // Canvas: three sections.
  const svg = (a, b, c) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220"><defs><radialGradient id="g" cx="30%" cy="30%" r="90%"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient></defs><rect width="320" height="220" fill="url(#g)"/></svg>`)
  const node = (type, x, y, w, h, data, extra = {}) => ({ id: id(), type, position: { x, y }, width: w, height: h, data, ...extra })
  const nodes = [
    node('section', 0, 0, 760, 560, { title: 'Ideas', tint: '--c-violet' }, { zIndex: -1 }),
    node('section', 820, 0, 760, 560, { title: 'Moodboard', tint: '--c-pink' }, { zIndex: -1 }),
    node('section', 0, 620, 1580, 470, { title: 'Projects', tint: '--c-blue' }, { zIndex: -1 }),
    node('note', 40, 90, 320, 200, { title: 'App idea', body: 'A study timer that dims the wallpaper while you focus, then shows a streak.' }),
    node('todo', 400, 90, 320, 250, { title: 'This week', tint: '--c-mint', items: [item('Sketch the timer UI', true), item('Pick a colour palette'), item('Ask Maya to test it')] }),
    node('note', 40, 320, 320, 200, { title: 'Quote', body: '"Make it work, make it right, make it fast."', tint: '--c-amber' }),
    node('image', 860, 90, 320, 220, { src: svg('#ffb38a', '#c2477a', '#2b1840'), caption: 'Sunset palette' }),
    node('image', 1220, 90, 320, 220, { src: svg('#8de1ff', '#3b6bd8', '#101a3a'), caption: 'Night city blues' }),
    node('image', 860, 330, 680, 200, { src: svg('#b6f5c9', '#2e9e78', '#0d2a26'), caption: 'Forest walk' }),
    node('project', 40, 710, 340, 340, { title: 'Weather bot', body: 'Texts me the forecast every morning.', src: svg('#9be7ff', '#5b4be0', '#1b1340'), href: '', tint: '--c-blue' }),
    node('project', 420, 710, 340, 340, { title: 'Portfolio', body: 'My site, rebuilt with a serif look.', src: svg('#ffd59e', '#ff7f6e', '#3a1d2c'), href: '', tint: '--c-coral' }),
    node('project', 800, 710, 340, 340, { title: 'Robotics', body: 'Autonomous routine for regionals.', src: svg('#d7c9ff', '#8d7fff', '#151229'), href: '', tint: '--c-violet' }),
    node('project', 1180, 710, 340, 340, { title: 'Game jam', body: '48 hours, one tiny puzzle game.', src: svg('#ffe6a8', '#f4b74a', '#2d2210'), href: '', tint: '--c-amber' }),
  ]
  localStorage.setItem('desk-canvas:nodes', JSON.stringify(nodes))
  localStorage.setItem('desk-canvas:seeded-sections', '1')
  localStorage.setItem('desk-canvas:viewport', JSON.stringify({ x: 70, y: 40, zoom: 0.62 }))
  localStorage.setItem('desk-canvas:theme', 'dark')
  localStorage.setItem('desk-canvas:bg', 'live')
  localStorage.setItem('desk-canvas:wall', 'demo.mp4')
  localStorage.setItem('desk-canvas:view', 'today')
  document.documentElement.dataset.wall = 'demo.mp4'
}

function mockFeeds() {
  const pad = (n) => String(n).padStart(2, '0')
  const at = (n, h, m = 0) => {
    const d = new Date()
    d.setHours(h, m, 0, 0)
    d.setDate(d.getDate() + n)
    return d.toISOString()
  }
  const allDay = (n, len) => {
    const s = new Date()
    s.setHours(0, 0, 0, 0)
    s.setDate(s.getDate() + n)
    const e = new Date(s)
    e.setDate(e.getDate() + len)
    return [s.toISOString(), e.toISOString()]
  }
  const ev = (title, start, end, color, isAll = false) => ({ id: title + start, title, start, end, allDay: isAll, calendar: 'Demo', color, location: '' })
  const [hs, he] = allDay(2, 2)
  const events = [
    ev('Standup', at(0, 10), at(0, 10, 15), '#5aa9ff'),
    ev('Physics lab', at(0, 14), at(0, 15, 30), '#3fd09a'),
    ev('Coffee with Maya', at(1, 11), at(1, 12), '#f4b74a'),
    ev('Hackathon', hs, he, '#ff7cc8', true),
    ev('Club meeting', at(4, 17), at(4, 18), '#8d7fff'),
    ev('Office hours', at(8, 15), at(8, 16), '#5aa9ff'),
    ev('Concert', at(12, 20), at(12, 23), '#ff7f6e'),
  ]
  const d = new Date()
  const health = { steps: 8432, active: 386, exercise: 24, stand: 9, sleep: 7.3, distance: 3.6, flights: 12, restingHR: 58, updated: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00` }
  return {
    '/health.json': JSON.stringify(health),
    '/events.json': JSON.stringify({ updated: new Date().toISOString(), events }),
    '/wallpapers/index.json': JSON.stringify([{ file: 'demo.mp4', name: 'Aurora (demo)' }]),
    '/plan.json': JSON.stringify({
      title: 'Plan',
      days: [{ text: 'Weekly review', time: '15 min' }, { text: 'Practice a talk out loud', time: '10 min' }, { text: 'Write one page', time: '20 min' }, { text: 'Build something small', time: '30 min' }, { text: 'Email one person', time: '10 min' }, null, { text: 'Work on an application', time: '45 min' }],
      daily: [{ text: 'Read 20 pages', time: '20 min' }, { text: 'Plan tomorrow', time: '5 min' }],
      note: 'Tonight: one thing you did well.',
    }),
  }
}

// ---- Chrome over the DevTools protocol --------------------------------------------------------------------------
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${join(tmp, 'profile')}`,
  `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' })

let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  target = await fetch('http://127.0.0.1:9333/json/list').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null)
}
if (!target) throw new Error('Chrome did not start')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let seq = 0
const pending = new Map()
const listeners = new Set()
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data)
  if (msg.id) {
    const p = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result)
  } else listeners.forEach((f) => f(msg))
}
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const i = ++seq
    pending.set(i, { resolve, reject })
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const js = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then((r) => r.result.value)

// Serve the mocked feeds and the demo wallpaper from Chrome itself.
await send('Page.enable')
await send('Runtime.enable')
// The wallpaper list is needed from the first load: an empty list would make the app drop the saved wallpaper.
let mocks = { '/wallpapers/index.json': JSON.stringify([{ file: 'demo.mp4', name: 'Aurora (demo)' }]) }
await send('Fetch.enable', { patterns: [{ urlPattern: '*health.json*' }, { urlPattern: '*events.json*' }, { urlPattern: '*plan.json*' }, { urlPattern: '*/wallpapers/*' }] })
listeners.add(async (msg) => {
  if (msg.method !== 'Fetch.requestPaused') return
  const { requestId, request } = msg.params
  const path = new URL(request.url).pathname
  const isVideo = path.endsWith('.mp4')
  const body = isVideo ? wallBytes : Buffer.from(mocks[path] ?? '[]')
  await send('Fetch.fulfillRequest', {
    requestId,
    responseCode: 200,
    responseHeaders: [{ name: 'Content-Type', value: isVideo ? 'video/mp4' : 'application/json' }],
    body: body.toString('base64'),
  }).catch(() => {})
})

await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.5, mobile: false })
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${demo})()` })
mocks = await (async () => {
  await send('Page.navigate', { url: BOARD })
  await sleep(800)
  return js(`(${mockFeeds})()`)
})()
await send('Page.reload')
await sleep(3500)

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 88 })
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(data, 'base64'))
  console.log(`docs/${name}.webp`)
}
const key = async (k) => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, text: type === 'keyDown' ? k : undefined })
}
const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
const center = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)

// ---- screenshots ------------------------------------------------------------------------------------------------
await shot('today')
await key('2'); await sleep(1200); await shot('week')
await key('3'); await sleep(1200)
const [mx, my] = await center('.month-cell.today')
await move(mx, my); await sleep(900); await shot('month')
await move(5, 5)
await key('4'); await sleep(1800); await shot('canvas')
await key('1'); await sleep(1200)
await js(`localStorage.setItem('desk-canvas:theme', 'light'); location.reload()`)
await sleep(3500); await shot('today-light')
// The GIF uses a still wallpaper: a moving one changes every pixel of every frame, which GIF can't compress.
await js(`localStorage.setItem('desk-canvas:theme', 'dark'); localStorage.setItem('desk-canvas:bg', 'still'); location.reload()`)
await sleep(3500)

// ---- demo GIF: a screencast of a short tour --------------------------------------------------------------------
const frames = []
listeners.add((msg) => {
  if (msg.method !== 'Page.screencastFrame') return
  frames.push({ data: msg.params.data, t: msg.params.metadata.timestamp })
  void send('Page.screencastFrameAck', { sessionId: msg.params.sessionId })
})
await send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: W, maxHeight: H })
await sleep(1200)
const bars = await js(`[...document.querySelectorAll('.pulse .bar-col')].map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })`)
for (const [x, y] of bars) { await move(x, y); await sleep(180) }
await move(5, 5)
const [cx, cy] = await center('#capture')
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 })
for (const ch of 'gym every monday 7am') { await send('Input.insertText', { text: ch }); await sleep(55) }
await sleep(1400)
await js(`document.activeElement.blur()`)
for (const k of ['2', '3', '4']) { await key(k); await sleep(1600) }
for (let i = 0; i < 14; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: -60 }); await sleep(60) }
await sleep(900)
for (let i = 0; i < 14; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY: 60 }); await sleep(60) }
await sleep(900)
await key('1'); await sleep(1500)
await send('Page.stopScreencast')

const fdir = join(tmp, 'frames')
mkdirSync(fdir)
let list = ''
frames.forEach((f, i) => {
  const file = join(fdir, `${String(i).padStart(5, '0')}.jpg`)
  writeFileSync(file, Buffer.from(f.data, 'base64'))
  const dur = i + 1 < frames.length ? Math.max(0.01, frames[i + 1].t - f.t) : 0.5
  list += `file '${file}'\nduration ${dur.toFixed(3)}\n`
})
writeFileSync(join(tmp, 'frames.txt'), list + `file '${join(fdir, `${String(frames.length - 1).padStart(5, '0')}.jpg`)}'\n`)
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'frames.txt'),
  '-vf', 'fps=10,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  join(OUT, 'demo.gif'),
])
console.log(`docs/demo.gif (${frames.length} frames)`)

ws.close()
chrome.kill()
rmSync(tmp, { recursive: true, force: true })
