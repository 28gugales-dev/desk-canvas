#!/bin/sh
# Builds the board and serves it at http://localhost:4747 for the DeskCanvas app, now and at every login.
# Re-run after any change to publish it. The running copy lives outside the source folder, in
# ~/Library/Application Support/desk-canvas, so moving or editing the code never breaks the wallpaper.
#
# Remove:  launchctl bootout gui/$(id -u)/dev.desk-canvas.serve
#          rm ~/Library/LaunchAgents/dev.desk-canvas.serve.plist
set -e
cd "$(dirname "$0")/.."

APP="$HOME/Library/Application Support/desk-canvas"
LABEL="dev.desk-canvas.serve"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

pnpm build
mkdir -p "$APP/web" "$HOME/Library/LaunchAgents"
rsync -a --delete dist/ "$APP/web/"
cp scripts/serve.py "$APP/serve.py"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/python3</string>
    <string>$APP/serve.py</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$APP/serve.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
# bootout returns before the old job is fully gone; retry so the restart never leaves it off.
for _ in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break; sleep 1; done
echo "Desk Canvas is live at http://localhost:4747"
