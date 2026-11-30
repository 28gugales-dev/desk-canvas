# Desk Canvas: context for AI coding agents

Read this before changing or setting up anything. It's the whole picture: what runs where, how data flows, the commands,
and the macOS quirks that already cost time once.

## What it is

An interactive macOS desktop wallpaper. A Vite + React 19 + TypeScript single-page app (the "board") is built to
static files, served on `http://localhost:4747` by a tiny Python server, and shown full-screen behind all windows by
a small Swift app (`DeskCanvas.app`) that hosts it in a `WKWebView`. Everything is local: no accounts, no backend, no
network calls except `localhost`.

```
iPhone Shortcut ──iCloud Drive──┐
macOS Calendar (EventKit) ──────┤  DeskCanvas.app (Swift, menu bar, LaunchAgent dev.desk-canvas.wallpaper)
                                │   • one borderless window per screen, just above desktop level, all Spaces
                                │   • WKWebView → http://localhost:4747
                                │   • every 5 min: copies health.json, exports events.json  ─┐
                                ▼                                                             ▼
             ~/Library/Application Support/desk-canvas/   ← serve.py (Python 3, LaunchAgent dev.desk-canvas.serve)
               web/ (built board)  health.json  events.json     serves web/ + /health.json + /events.json
```

Board state (tasks, habits, lists, canvas, preferences) lives in the web view's `localStorage`, under keys
`desk-canvas:*`. On disk that's `~/Library/WebKit/dev.desk-canvas.wallpaper`. A browser at `localhost:4747` has its
own separate storage.

## Setting it up for a user

1. Ask the user one question first: **clickable board or not?** Clickable hides Finder's desktop icons
   (`defaults write com.apple.finder CreateDesktop false`), since their invisible full-screen layer otherwise eats
   every click. Their files stay in `~/Desktop`.
2. Run `sh scripts/setup.sh --clickable` or `sh scripts/setup.sh --no-clickable`. It's idempotent and fails with a
   clear message when a tool is missing (Xcode CLT, Node 20.19+/22.12+, pnpm). Fix that and re-run.
3. Optional, user-driven (each needs the user, not you):
   - **Wallpapers**: `pnpm add-wallpaper <video files>` (needs `brew install ffmpeg`), then `pnpm install:wallpaper`.
     Use only videos the user provides. Never commit `public/wallpapers/`.
   - **Calendar**: the user adds their Google (or other) account in System Settings → Internet Accounts with
     Calendars on, and clicks Allow on the "Desk Canvas would like to access your calendars" prompt. You can't sign
     in for them.
   - **Health**: the user builds the iPhone Shortcut in `HEALTH.md` on their phone.
4. Verify: `curl -s -o /dev/null -w '%{http_code}' http://localhost:4747/` prints `200`, and
   `pgrep -fl DeskCanvas` shows the app. Window check: the swift snippet under "Debugging" below.

## Commands

| Command | Does |
| --- | --- |
| `pnpm dev` | Vite dev server with hot reload (for working on the UI in a browser) |
| `pnpm build` | Type-check (`tsc -b`) + production build into `dist/` |
| `pnpm test` | `node --test tests/*.test.ts`: the capture-box parser and the Health file parser |
| `pnpm lint` | oxlint |
| `pnpm install:wallpaper` | `scripts/install.sh`: build, rsync `dist/` to the Application Support folder, (re)start the server agent |
| `pnpm install:desktop` | `native/build.sh`: compile the Swift app, write its Info.plist, ad-hoc sign, (re)start its agent |
| `pnpm add-wallpaper [files]` | Re-encode videos into `public/wallpapers/` and rebuild `public/wallpapers/index.json` |
| `pnpm setup` / `pnpm uninstall` | Full install / full removal |
| `pnpm capture-docs` | Regenerate `docs/*.webp` and `docs/demo.gif` for the README: headless Chrome, demo data, mocked feeds, a generated gradient wallpaper. Needs Chrome, ffmpeg and a running server (`pnpm install:wallpaper` first). |

After `pnpm install:wallpaper` the running wallpaper keeps the old page until it reloads: menu bar → Reload, or
`launchctl kickstart -k gui/$(id -u)/dev.desk-canvas.wallpaper`, which restarts the app.

## File map

| Path | What's in it |
| --- | --- |
| `index.html` | Applies the saved theme / background / wallpaper prefs to `<html data-*>` before first paint |
| `src/App.tsx` | Shell: backdrop (aurora or video), masthead with the view nav and toolbar, wallpaper picker, keys 1–5 and `/` |
| `src/store.ts` | The data store: `useSyncExternalStore` over `localStorage`, cross-tab sync, types `Task`/`Habit`/`List`, all actions and selectors, date helpers (`dayKey`, `fmt`, `startOfWeek`…) |
| `src/parse.ts` | `parseCapture()`: chrono-node natural-language dates plus repeat rules; `nextDue()` |
| `src/views.tsx` | Today (bento grid, incl. the `MiniMonth` square calendar), Week, Month (one scroll of weeks, 6 months back to 12 ahead), History |
| `src/widgets.tsx` | Tile, TaskRow, Capture, Alerts, Lists, Habits tracker, ReminderRows, DayTip, `useHoverTip` (portal glass tooltip) |
| `src/health.tsx`, `src/health-data.ts` | Health tile (rings, KPIs, Today/Week tabs); metric list, goals, parsing of `/health.json` |
| `src/plan.tsx` | Plan tile: today's block and daily steps from `public/plan.json` (gitignored, personal; no file, no tile). Ticks live in the store |
| `src/calendar.ts` | One shared poller for `/events.json`; `eventsOn(day)`, `eventTime()`. Optional gitignored `public/calendars.json` `{ "hide": [names] }` drops shared calendars |
| `src/canvas.tsx`, `src/cards.tsx` | React Flow board: note / todo / image / project / section nodes, eased wheel zoom, section drag-carry, paste/drop images |
| `src/wallpapers.ts` | Loads `public/wallpapers/index.json` |
| `src/index.css` | Tokens (dark and light), glass, shell, nav, and the `:root[data-wall]` wallpaper-mode overrides (feathered blur halos) |
| `src/styles/{widgets,views,canvas}.css` | Component styles |
| `scripts/serve.py` | Localhost server with HTTP Range support (WebKit needs it for `<video>`) plus the fixed `/health.json` and `/events.json` routes |
| `scripts/{setup,install,uninstall,add-wallpaper}.sh` | See Commands |
| `native/DeskCanvas.swift` | The wallpaper app. `native/build.sh` builds it. |
| `HEALTH.md` | iPhone Shortcut instructions for Apple Health |
| `tests/` | node:test files (run TypeScript directly via Node's type stripping) |
| `docs/` | README screenshots and demo GIF (generated by `scripts/capture-docs.mjs`) |
| `.github/workflows/ci.yml` | CI: build, test and lint on Ubuntu; compile the Swift app on macOS |

## Conventions

- pnpm only (lockfile). No new dependencies for a few lines of code.
- 2-space indent, single quotes, no semicolons, `type` imports. Comments explain *why*, one line.
- Design language: Bricolage Grotesque (bundled; weight 300, 200 and tight when large) for reading text, mono uppercase kickers, hairline frames, accent violet
  `#8d7fff` (dark) / `#5b4be0` (light), palette `--c-violet/blue/mint/coral/amber/pink`. Use the tokens in
  `src/index.css`; don't hard-code colours.
- With a wallpaper (`:root[data-wall]`): no panels or borders. Each block gets a feathered `backdrop-filter` halo
  that's a blur with no tint, so it never darkens the video. No text shadows or glows around letters. Never stack
  blur layers. Avoid `backdrop-filter` on anything that moves (canvas cards) because it's
  recomputed over the video every frame.
- Respect `prefers-reduced-motion`.
- New `localStorage` keys use the `desk-canvas:` prefix. One-time migrations or seeds are pure functions plus a flag
  set in a `useEffect`, because StrictMode runs initializers twice.
- Before calling something done: `pnpm build && pnpm test`, then look at it (`pnpm dev`, or `pnpm install:wallpaper`
  and open `http://localhost:4747`).

## macOS gotchas (learned the hard way)

- **Screens.** One window and web view per screen, sharing one data store. Anything saved to `localStorage` that both
  boards show needs a `storage` listener, or one screen saves over the other.
- **Stage Manager.** Its recent-apps strip covers the board's left edge. The Swift app loads the board with `?stage`
  when Stage Manager is on with recent apps shown, and the board moves Reminders (the tile under it) right. Toggling it needs a Reload.
- **Links.** `target="_blank"` links open in the default browser (the app's `WKUIDelegate`); a plain link would replace
  the board in the wallpaper.
- **Window level.** The board window sits at `CGWindowLevelForKey(.desktopWindow) + 1`. Other live-wallpaper apps
  (e.g. "livewall") draw at exactly the desktop level and would cover it when clicked. It must stay below
  `.desktopIconWindow`.
- **Clicks.** The window always accepts mouse input (`ignoresMouseEvents = false`). It only receives clicks when
  Finder's desktop icon layer is off (`CreateDesktop false`). "Edit board" raises it above the icon level for
  users who keep their icons.
- **iCloud Drive is TCC-protected.** The Python server (a background LaunchAgent) can't read
  `~/Library/Mobile Documents`. The Swift app can (macOS asks the user once), so it copies `health.json` next to the
  server.
- **Ad-hoc signing.** Every `native/build.sh` re-signs the app, and macOS may ask again for Calendar or iCloud access.
- **launchctl race.** `bootout` returns before the job is gone, so the scripts retry `bootstrap` (it fails with
  `Input/output error 5` otherwise).
- **AI-built Shortcuts** sometimes write hand-made JSON: `{{ ... }}`, `"sleep": ,`, numbers as strings like
  `"7,412"`. `parseHealthText()` repairs those. Keep it lenient. Empty values just show "–".
- **Health data sources.** Exercise minutes, stand hours and usually resting HR exist only with an Apple Watch.
  Fitbit and others sync steps, distance, sleep and heart rate through their own apps.
- **Distance unit** comes from the phone's region (miles in the US). The tile labels it `mi`
  (`METRICS` in `src/health-data.ts`).

## Debugging

```bash
curl -s http://localhost:4747/health.json; curl -s http://localhost:4747/events.json | head -c 300
cat "$HOME/Library/Application Support/desk-canvas/serve.log"
launchctl print gui/$(id -u)/dev.desk-canvas.wallpaper | grep -E 'state|last exit'
# Is the board window on screen, and at what layer?
cat > /tmp/w.swift <<'EOF'
import CoreGraphics
for w in CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]] where (w[kCGWindowLayer as String] as? Int ?? 0) < -1000 {
  print(w[kCGWindowLayer as String]!, w[kCGWindowOwnerName as String] ?? "", "onscreen:", w[kCGWindowIsOnscreen as String] ?? "no")
}
EOF
swift /tmp/w.swift
```

This is a public repo. Never commit personal content: wallpaper videos (`public/wallpapers/`, usually copyrighted
clips), personal screenshots (`public/projects/` is gitignored for that reason), or real board, health or calendar
data. README images must come from `pnpm capture-docs`, which uses demo data only.

Privacy: `health.json` and `events.json` are the user's personal data. Read them locally to debug, but never paste
them into commits, issues or external services.
