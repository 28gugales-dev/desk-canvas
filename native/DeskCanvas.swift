// DeskCanvas: shows the board (http://localhost:4747) as the desktop wallpaper.
//
// Wallpaper mode: on each screen, a borderless window just above the system's desktop level, on every Space, that takes
// the mouse and keyboard directly. Finder's desktop icons are turned off (`defaults write com.apple.finder CreateDesktop false`),
// otherwise their invisible full-screen layer would catch every click first.
// Edit mode (menu bar → Edit board): the window rises just above the desktop icons and takes clicks and
// typing. Switching to any other app drops it back to wallpaper mode.

import Cocoa
import EventKit
import WebKit

// ?stage tells the board to leave room for Stage Manager's recent-apps strip on the left. Read at each (re)load.
var boardURL: URL {
  let wm = UserDefaults(suiteName: "com.apple.WindowManager")
  let strip = wm?.bool(forKey: "GloballyEnabled") == true && wm?.bool(forKey: "AutoHide") != true
  return URL(string: "http://localhost:4747/" + (strip ? "?stage" : ""))!
}

// Apple Health: the iPhone Shortcut (HEALTH.md) saves today's numbers to iCloud Drive, either in a DeskCanvas folder or
// in Shortcuts' own folder (the only place it can save without asking). This app copies the newer one next to the board
// server, which can't read iCloud Drive itself. macOS asks once for iCloud Drive access.
let home = FileManager.default.homeDirectoryForCurrentUser
let healthSources = [
  "Library/Mobile Documents/com~apple~CloudDocs/DeskCanvas/health.json",
  "Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents/health.json", // iCloud Drive/Shortcuts
].map { home.appendingPathComponent($0) }
let healthCopy = home.appendingPathComponent("Library/Application Support/desk-canvas/health.json")

// Calendar: everything in macOS Calendar (Google accounts added in System Settings → Internet Accounts included),
// from 6 weeks back to 10 weeks ahead, written next to the board server as events.json. macOS asks once for access.
let eventStore = EKEventStore()
let eventsCopy = home.appendingPathComponent("Library/Application Support/desk-canvas/events.json")

func exportEvents() {
  let done: (Bool, Error?) -> Void = { granted, _ in if granted { DispatchQueue.main.async(execute: writeEvents) } }
  if #available(macOS 14.0, *) {
    eventStore.requestFullAccessToEvents(completion: done)
  } else {
    eventStore.requestAccess(to: .event, completion: done)
  }
}

private func hex(_ color: NSColor?) -> String {
  guard let c = color?.usingColorSpace(.sRGB) else { return "#8d7fff" }
  return String(format: "#%02x%02x%02x", Int(c.redComponent * 255), Int(c.greenComponent * 255), Int(c.blueComponent * 255))
}

private func writeEvents() {
  let cal = Calendar.current
  let today = cal.startOfDay(for: Date())
  guard let from = cal.date(byAdding: .day, value: -42, to: today), let to = cal.date(byAdding: .day, value: 70, to: today)
  else { return }
  let iso = ISO8601DateFormatter()
  iso.timeZone = .current
  let events = eventStore.events(matching: eventStore.predicateForEvents(withStart: from, end: to, calendars: nil)).map {
    e -> [String: Any] in
    [
      "id": e.eventIdentifier ?? UUID().uuidString,
      "title": e.title ?? "",
      "start": iso.string(from: e.startDate),
      "end": iso.string(from: e.endDate),
      "allDay": e.isAllDay,
      "calendar": e.calendar.title,
      "color": hex(e.calendar.color),
      "location": e.location ?? "",
    ]
  }
  let body: [String: Any] = ["updated": iso.string(from: Date()), "events": events]
  guard let data = try? JSONSerialization.data(withJSONObject: body) else { return }
  try? data.write(to: eventsCopy, options: .atomic)
}

func copyHealth() {
  let modified = { (u: URL) in (try? u.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast }
  guard let newest = healthSources.max(by: { modified($0) < modified($1) }),
    let data = try? Data(contentsOf: newest)
  else { return }
  try? data.write(to: healthCopy, options: .atomic)
}

/// Borderless windows can't take keyboard focus unless they say so.
final class BoardWindow: NSWindow {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { true }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
  private var windows: [BoardWindow] = [] // one per screen
  private var status: NSStatusItem!
  private var editItem: NSMenuItem!
  private var editing = false

  // One above the desktop level, so other wallpaper apps drawing there (e.g. livewall) can't cover the board;
  // still far below the desktop icons.
  private let wallpaperLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
  private let editLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1)

  func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.setActivationPolicy(.accessory) // menu bar only, no Dock icon

    let menu = NSMenu()
    editItem = menu.addItem(withTitle: "Edit board", action: #selector(toggleEdit), keyEquivalent: "e")
    menu.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r")
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit Desk Canvas", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    status.button?.image = NSImage(systemSymbolName: "rectangle.3.group", accessibilityDescription: "Desk Canvas")
    status.menu = menu

    NotificationCenter.default.addObserver(
      self, selector: #selector(screensChanged),
      name: NSApplication.didChangeScreenParametersNotification, object: nil)
    // Clicking into any other app puts the board back behind everything.
    NSWorkspace.shared.notificationCenter.addObserver(
      self, selector: #selector(otherAppActivated(_:)),
      name: NSWorkspace.didActivateApplicationNotification, object: nil)

    screensChanged()

    copyHealth()
    exportEvents()
    Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { _ in
      copyHealth()
      exportEvents()
    }
    // Re-export as soon as Calendar syncs a change, instead of waiting for the timer.
    NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: eventStore, queue: .main) { _ in exportEvents() }
  }

  /// The boards share one data store, so a change on one screen shows on the others.
  private func makeWindow() -> BoardWindow {
    let config = WKWebViewConfiguration()
    config.mediaTypesRequiringUserActionForPlayback = [] // the wallpaper video autoplays
    config.websiteDataStore = .default() // keeps the board's saved data between launches

    let web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.load(URLRequest(url: boardURL))

    let window = BoardWindow(contentRect: .zero, styleMask: .borderless, backing: .buffered, defer: false)
    window.contentView = web
    window.backgroundColor = .black
    window.hasShadow = false
    window.isReleasedWhenClosed = false
    window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
    return window
  }

  private func setEditing(_ on: Bool) {
    editing = on
    editItem.state = on ? .on : .off
    if on { NSApp.activate(ignoringOtherApps: true) }
    for window in windows {
      window.ignoresMouseEvents = false
      window.level = on ? editLevel : wallpaperLevel
      window.orderFrontRegardless() // this menu bar app is rarely active, and plain orderFront needs it to be
    }
    // Typing goes to the board on the screen the pointer is on.
    if on { (windows.first { $0.frame.contains(NSEvent.mouseLocation) } ?? windows.first)?.makeKey() }
  }

  @objc private func toggleEdit() { setEditing(!editing) }
  @objc private func reload() {
    copyHealth()
    exportEvents()
    for window in windows { (window.contentView as? WKWebView)?.load(URLRequest(url: boardURL)) }
  }

  /// Matches the windows to the screens, at launch and whenever one is plugged, unplugged or resized.
  @objc private func screensChanged() {
    let screens = NSScreen.screens
    while windows.count > screens.count { windows.removeLast().close() }
    while windows.count < screens.count { windows.append(makeWindow()) }
    for (window, screen) in zip(windows, screens) { window.setFrame(screen.frame, display: true) }
    setEditing(editing)
  }

  @objc private func otherAppActivated(_ note: Notification) {
    let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
    if editing, app?.processIdentifier != ProcessInfo.processInfo.processIdentifier { setEditing(false) }
  }

  // Links that open a new tab (target="_blank") go to the default browser instead of replacing the board.
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  // The local server may still be starting at login: retry until the board loads.
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak webView] in webView?.load(URLRequest(url: boardURL)) }
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
