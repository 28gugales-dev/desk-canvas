<div align="center">

# Desk Canvas

**Your to-do list, calendar, habits and notes, living on your Mac's wallpaper.**

A Notion-style dashboard and infinite canvas that sits behind your windows, over a blurred live-video background.
Local-first: no account, no cloud, no tracking.

![macOS 13+](https://img.shields.io/badge/macOS-13%2B-000?logo=apple&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Swift](https://img.shields.io/badge/Swift-wallpaper%20app-f05138?logo=swift&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-8d7fff)

![Desk Canvas: the Today view over a live wallpaper](docs/today.webp)

</div>

## See it move

![A tour: hover the weekly pulse, type a reminder in plain English, switch views, zoom the canvas](docs/demo.gif)

## What's in it

<table>
<tr>
<td width="50%">

**Today**: a bento of everything that matters now.
Today's events and tasks, reminders, a month of squares you hover to see a day and click to add to it, click-to-edit lists, a
weekly pulse, alerts (overdue / today / upcoming),
Apple Health rings, and a bullet-journal habit tracker.

</td>
<td width="50%">

**Capture in plain English**: type `remind me tuesday 11/20 physics test` or `gym every monday 7am`.
Dates, times and repeats (daily, weekly, monthly, every weekday) are parsed as you type.

</td>
</tr>
<tr>
<td><img src="docs/week.webp" alt="Week view: seven ruled columns of events and tasks"></td>
<td><img src="docs/month.webp" alt="Month view with a glass hover tip listing a day's events"></td>
</tr>
<tr>
<td align="center"><b>Week</b>: seven ruled columns</td>
<td align="center"><b>Month</b>: hover any day for a glass tip</td>
</tr>
<tr>
<td><img src="docs/canvas.webp" alt="Infinite canvas with Ideas, Moodboard and Projects sections"></td>
<td><img src="docs/today-light.webp" alt="Today view in light mode"></td>
</tr>
<tr>
<td align="center"><b>Canvas</b>: notes, to-dos, images and project cards in sections, with eased zoom</td>
<td align="center"><b>Light mode</b>, and a <b>History</b> view with a heatmap and log</td>
</tr>
</table>

- **Live wallpapers** from your own video clips. Panels melt into one feathered blur, so text stays readable and the
  video still shows.
- **Calendar**: anything in macOS Calendar, including Google, iCloud and Outlook accounts.
- **Apple Health**: steps, move, exercise, sleep, distance and more, through an iPhone Shortcut. Works with Fitbit
  and others that sync to Apple Health.
- **Clickable wallpaper**: tick tasks and type right on your desktop, or keep it click-through and use
  menu bar → Edit board.

## Install

You need **macOS 13+**, the **Xcode Command Line Tools** (`xcode-select --install`) and **Node.js 20.19+**.

```bash
git clone https://github.com/28gugales-dev/desk-canvas.git
cd desk-canvas
sh scripts/setup.sh
```

That's it. Setup checks your tools, installs, tests, builds, and starts Desk Canvas now and at every login. At the
end it asks whether to make the board **clickable**: that hides Finder's desktop icons, and your files stay in
`~/Desktop`.

> **Using an AI coding agent?** Point it at this repo and say "set this up". [AGENTS.md](AGENTS.md) has everything it
> needs: the architecture, every command, and the macOS quirks.

### Make it yours

| Add | How |
| --- | --- |
| **Live wallpaper** | `brew install ffmpeg`, then `pnpm add-wallpaper ~/Movies/clip.mp4 && pnpm install:wallpaper`. Pick it from the 🖼 button. |
| **Google Calendar** | System Settings → Internet Accounts → Google, with Calendars on. Allow Desk Canvas when macOS asks. |
| **Apple Health** | Build the iPhone Shortcut in [HEALTH.md](HEALTH.md) (about 10 minutes, or let Shortcuts' AI build it). |

## Use it

| | |
| --- | --- |
| `1` – `5` | Today, Week, Month, Canvas, History |
| `/` | Jump to the capture box |
| Canvas | Double-click for a note · drag a section to move what's in it · scroll or pinch to zoom · Delete removes |
| Menu bar icon | Edit board · Reload · Quit |

## How it works

```mermaid
flowchart LR
  subgraph Mac
    APP["DeskCanvas.app<br/>(Swift · WKWebView<br/>at desktop level)"]
    SRV["serve.py<br/>localhost:4747"]
    WEB["React board<br/>(Vite build)"]
    CAL[("macOS Calendar<br/>EventKit")]
    ICL[("iCloud Drive")]
  end
  PHONE["iPhone Shortcut<br/>Apple Health"] --> ICL
  CAL -- events.json --> APP
  ICL -- health.json --> APP
  APP -- copies feeds --> SRV
  SRV -- serves --> WEB
  APP -- shows --> WEB
```

- A **React 19 + TypeScript** app (Vite) is the board. Everything you add lives in the web view's local storage.
- A **small Python server** (Python ships with macOS) serves it on `localhost` only, with the byte-range support
  WebKit needs for video.
- A **~200-line Swift app** puts a borderless `WKWebView` just above the desktop layer, on every screen and Space, and exports
  your calendar and Health numbers for the board. Two LaunchAgents keep both running.

## Develop

```bash
pnpm dev                 # hot-reload the board in a browser
pnpm build && pnpm test  # type-check, build, run the tests
pnpm install:wallpaper   # publish to your desktop (then menu bar → Reload)
pnpm install:desktop     # rebuild the Swift app after editing native/
pnpm capture-docs        # regenerate the README screenshots and GIF (demo data, headless Chrome)
```

## Uninstall

```bash
sh scripts/uninstall.sh
```

This removes the app, both login items and the published board, and brings back your desktop icons. Your board's
content stays in `~/Library/WebKit/dev.desk-canvas.wallpaper` until you delete that folder.

## License

[MIT](LICENSE)
