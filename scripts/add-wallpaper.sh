#!/bin/sh
# Adds live wallpapers to the board. Each video is re-encoded to 1280x720 H.264 with no audio (it sits under a blur,
# so 4K is wasted) into public/wallpapers/, then public/wallpapers/index.json is rebuilt; the board's background
# picker reads that file. Both are gitignored: wallpapers are your own videos.
#
#   pnpm add-wallpaper ~/Movies/rain.mp4 ~/Downloads/city.mov   add videos
#   pnpm add-wallpaper                                          only rebuild the index (after deleting a file)
#
# Then run `pnpm install:wallpaper` to publish to the desktop board.
set -e
cd "$(dirname "$0")/.."
mkdir -p public/wallpapers

for src in "$@"; do
  [ -f "$src" ] || { echo "Not a file: $src" >&2; exit 1; }
  command -v ffmpeg >/dev/null || { echo "Needs ffmpeg: brew install ffmpeg" >&2; exit 1; }
  # "My Rain (4K).mov" -> my-rain-4k
  slug=$(basename "$src" | sed 's/\.[^.]*$//' | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9][^a-z0-9]*/-/g; s/^-//; s/-$//')
  [ -n "$slug" ] || slug="wallpaper-$(date +%s)"
  ffmpeg -loglevel error -y -i "$src" -an -vf "scale=1280:-2,fps=30,format=yuv420p" \
    -c:v libx264 -crf 28 -movflags +faststart "public/wallpapers/$slug.mp4"
  echo "Added $slug"
done

# index.json: [{ "file": "night-station.mp4", "name": "Night station" }, ...]
node -e '
const fs = require("fs")
const files = fs.readdirSync("public/wallpapers").filter((f) => f.endsWith(".mp4")).sort()
const name = (f) => { const s = f.replace(/\.mp4$/, "").replace(/-/g, " "); return s[0].toUpperCase() + s.slice(1) }
fs.writeFileSync("public/wallpapers/index.json", JSON.stringify(files.map((f) => ({ file: f, name: name(f) })), null, 2) + "\n")
console.log(files.length + " wallpaper(s) in public/wallpapers/index.json")
'
