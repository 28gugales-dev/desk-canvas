"""Serves the built board on http://localhost:4747 for the DeskCanvas wallpaper app.

Python's built-in server, plus HTTP Range support: WebKit (what the DeskCanvas app uses) won't play
<video> without it. Listens on 127.0.0.1 only, so nothing outside this Mac can reach it.
Runs with macOS's /usr/bin/python3 (3.9), so no third-party packages.
"""

import http.server
import io
import os
import re

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
PORT = 4747
# Apple Health numbers: the iPhone Shortcut (HEALTH.md) writes them to iCloud Drive, and the DeskCanvas app copies
# them here, since macOS won't let this background server read iCloud Drive itself. Fixed path: nothing else is exposed.
HEALTH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "health.json")
# Calendar events (incl. Google calendars added to macOS Calendar), exported by the DeskCanvas app via EventKit.
EVENTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "events.json")
DATA = {"/health.json": HEALTH, "/events.json": EVENTS}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        self._remaining = None
        super().__init__(*args, directory=WEB, **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        self._remaining = None
        data = DATA.get(self.path.split("?")[0])
        if data:
            return self.send_data(data)
        path = self.translate_path(self.path)
        rng = self.headers.get("Range")
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip()) if rng else None
        if not m or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        first, last = m.groups()
        if first == "":
            if last == "":
                return super().send_head()
            start, end = max(0, size - int(last)), size - 1  # suffix range: last N bytes
        else:
            start, end = int(first), int(last) if last else size - 1
        end = min(end, size - 1)
        if start > end:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return None
        f = open(path, "rb")
        f.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._remaining = end - start + 1
        return f

    def send_data(self, path):
        try:
            with open(path, "rb") as f:
                body = f.read()
        except OSError:
            self.send_error(404, "Not exported yet")
            return None
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return io.BytesIO(body)

    def copyfile(self, source, outputfile):
        n = self._remaining
        if n is None:
            return super().copyfile(source, outputfile)
        while n > 0:
            chunk = source.read(min(64 * 1024, n))
            if not chunk:
                break
            outputfile.write(chunk)
            n -= len(chunk)


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
