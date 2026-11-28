#!/bin/sh
# Removes everything setup.sh installed: both LaunchAgents, the DeskCanvas app, the published board in
# ~/Library/Application Support/desk-canvas, and brings back Finder's desktop icons.
# Your board's content (tasks, notes, canvas) lives in the app's web storage and is kept; the last line says where.
cd "$(dirname "$0")/.."
uid=$(id -u)

for label in dev.desk-canvas.wallpaper dev.desk-canvas.serve; do
  launchctl bootout "gui/$uid/$label" 2>/dev/null || true
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
rm -rf "$HOME/Applications/DeskCanvas.app" "$HOME/Library/Application Support/desk-canvas"

if [ "$(defaults read com.apple.finder CreateDesktop 2>/dev/null)" = 0 ]; then
  defaults write com.apple.finder CreateDesktop true
  killall Finder 2>/dev/null || true
  echo "Desktop icons are back."
fi

echo "Desk Canvas removed. Your macOS wallpaper shows again."
echo "Board content is kept in ~/Library/WebKit/dev.desk-canvas.wallpaper (delete that folder to erase it)."
