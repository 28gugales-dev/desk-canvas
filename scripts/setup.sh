#!/bin/sh
# One-command setup on a Mac: checks the tools, installs dependencies, runs the tests, builds the board, starts the
# local server (http://localhost:4747) and the DeskCanvas wallpaper app, both now and at every login.
#
#   sh scripts/setup.sh               asks whether to make the board clickable (hides Finder's desktop icons)
#   sh scripts/setup.sh --clickable   clickable, no question
#   sh scripts/setup.sh --no-clickable  wallpaper only (click through to the desktop), no question
#
# Safe to re-run: every step replaces what it made last time. Undo everything with `sh scripts/uninstall.sh`.
set -e
cd "$(dirname "$0")/.."

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }

clickable=ask
for arg in "$@"; do
  case "$arg" in
    --clickable) clickable=yes ;;
    --no-clickable) clickable=no ;;
    *) fail "Unknown option: $arg (use --clickable or --no-clickable)" ;;
  esac
done

say "1/6  Checking tools"
[ "$(uname)" = Darwin ] || fail "Desk Canvas runs on macOS only."
major=$(sw_vers -productVersion | cut -d. -f1)
[ "$major" -ge 13 ] || fail "Needs macOS 13 or later (found $(sw_vers -productVersion))."
xcode-select -p >/dev/null 2>&1 && command -v swiftc >/dev/null ||
  fail "Needs the Xcode Command Line Tools for the Swift wallpaper app. Run: xcode-select --install, then re-run this."
command -v node >/dev/null || fail "Needs Node.js 20.19 or later: https://nodejs.org (or: brew install node)."
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) || (a === 20 && b >= 19) ? 0 : 1)' ||
  fail "Needs Node.js 20.19+ or 22.12+ (found $(node -v))."
if ! command -v pnpm >/dev/null; then
  echo "pnpm not found; enabling it through corepack (ships with Node)."
  corepack enable pnpm 2>/dev/null || fail "Could not enable pnpm. Run: npm install -g pnpm, then re-run this."
fi
command -v ffmpeg >/dev/null || echo "Optional: ffmpeg isn't installed. You need it only to add live wallpapers (brew install ffmpeg)."
echo "macOS $(sw_vers -productVersion), node $(node -v), pnpm $(pnpm -v), $(swiftc --version 2>&1 | head -1)"

say "2/6  Installing dependencies"
pnpm install --frozen-lockfile

say "3/6  Running tests"
pnpm test

say "4/6  Building the board and starting its server (http://localhost:4747)"
sh scripts/add-wallpaper.sh # (re)builds the wallpaper index; zero wallpapers is fine
sh scripts/install.sh

say "5/6  Building the DeskCanvas wallpaper app"
sh native/build.sh

say "6/6  Clickable board"
if [ "$clickable" = ask ]; then
  if [ -t 0 ]; then
    printf 'Make the board clickable? This hides Finder'"'"'s desktop icons (files stay in ~/Desktop). [y/N] '
    read -r answer
    case "$answer" in [yY]*) clickable=yes ;; *) clickable=no ;; esac
  else
    clickable=no
  fi
fi
if [ "$clickable" = yes ]; then
  defaults write com.apple.finder CreateDesktop false
  killall Finder 2>/dev/null || true
  echo "Desktop icons hidden: click and type on the board directly."
else
  echo "Left as a wallpaper: menu bar icon → Edit board to use it."
  echo "(Make it clickable later: defaults write com.apple.finder CreateDesktop false && killall Finder)"
fi

say "Done. Desk Canvas is your wallpaper."
cat <<'EOF'
Next, all optional:
  • Live wallpapers:  pnpm add-wallpaper ~/Movies/some-video.mp4 && pnpm install:wallpaper
  • Calendar:         System Settings → Internet Accounts → add Google (or any) account with Calendars on.
                      Allow "Desk Canvas" calendar access when macOS asks. Events show within 5 minutes.
  • Apple Health:     build the iPhone Shortcut in HEALTH.md.
  • Menu bar icon:    Edit board, Reload, Quit.
EOF
