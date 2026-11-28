#!/bin/sh
# Compiles the DeskCanvas wallpaper helper into ~/Applications and starts it now and at every login.
# Needs the board server (scripts/install.sh) for http://localhost:4747.
#
# Remove:  launchctl bootout gui/$(id -u)/dev.desk-canvas.wallpaper
#          rm ~/Library/LaunchAgents/dev.desk-canvas.wallpaper.plist; rm -rf ~/Applications/DeskCanvas.app
set -e
cd "$(dirname "$0")"

APP="$HOME/Applications/DeskCanvas.app"
LABEL="dev.desk-canvas.wallpaper"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

mkdir -p "$APP/Contents/MacOS" "$HOME/Library/LaunchAgents"
swiftc -O DeskCanvas.swift -o "$APP/Contents/MacOS/DeskCanvas"

# LSUIElement: menu bar only. NSAllowsLocalNetworking: lets the web view load plain-http localhost.
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$LABEL</string>
  <key>CFBundleName</key><string>Desk Canvas</string>
  <key>CFBundleExecutable</key><string>DeskCanvas</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSCalendarsFullAccessUsageDescription</key><string>Shows your calendar events on the Desk Canvas board.</string>
  <key>NSCalendarsUsageDescription</key><string>Shows your calendar events on the Desk Canvas board.</string>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
EOF
codesign --force --sign - "$APP"

# Restart after a crash, but not after "Quit Desk Canvas" from the menu bar.
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$APP/Contents/MacOS/DeskCanvas</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
# bootout returns before the old job is fully gone; retry so the restart never leaves it off.
for _ in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break; sleep 1; done
echo "Desk Canvas is on your desktop. Click it to use it (needs Finder desktop icons off: defaults write com.apple.finder CreateDesktop false; killall Finder)."
