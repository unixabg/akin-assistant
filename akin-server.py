#!/usr/bin/env python3
"""
akin-assistant server v2.0.0 — serves the Akin voice assistant page, saves
greeting snapshots, and (optionally) logs conversations.

Copyright (C) 2026 the akin-assistant contributors

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

Usage:
    python3 akin-server.py [port]        (default port 8000)

Put this script in the same folder as robot-assistant.html, run it, then open
    http://<this-machine's-IP>:8000/robot-assistant.html
on each Chromebook.

Endpoints the page uses (both opt-in via the robot's settings):
  POST /snapshot  — JPEG frame that triggered a greeting -> ./snapshots/
  POST /log       — one JSON record per Q&A -> ./conversations/akin-YYYYMMDD.jsonl
Everything stays on this machine. Standard library only — no installs needed.
Review logs with e.g.:  less conversations/akin-*.jsonl
"""

import datetime
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

SNAP_DIR = "snapshots"
LOG_DIR = "conversations"
MAX_SNAPSHOTS = 500          # oldest photos are deleted beyond this count
MAX_UPLOAD_BYTES = 5_000_000  # reject anything over ~5 MB


def prune_snapshots():
    try:
        files = sorted(
            f for f in os.listdir(SNAP_DIR)
            if f.startswith("visitor-") and f.endswith(".jpg")
        )
        for old in files[:-MAX_SNAPSHOTS]:
            os.remove(os.path.join(SNAP_DIR, old))
    except OSError:
        pass


class AkinHandler(SimpleHTTPRequestHandler):
    def _read_body(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            return None
        if length <= 0 or length > MAX_UPLOAD_BYTES:
            return None
        return self.rfile.read(length)

    def _reply_json(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = self.path.rstrip("/")
        if path == "/snapshot":
            data = self._read_body()
            if data is None:
                self.send_error(400, "Bad snapshot size")
                return
            os.makedirs(SNAP_DIR, exist_ok=True)
            name = datetime.datetime.now().strftime("visitor-%Y%m%d-%H%M%S-%f")[:-3] + ".jpg"
            with open(os.path.join(SNAP_DIR, name), "wb") as f:
                f.write(data)
            prune_snapshots()
            self._reply_json({"saved": name})
            print("  [snapshot] saved", name, "(%d KB)" % (len(data) // 1024))
            return

        if path == "/log":
            data = self._read_body()
            if data is None:
                self.send_error(400, "Bad log size")
                return
            try:
                record = json.loads(data)
            except (ValueError, UnicodeDecodeError):
                self.send_error(400, "Log must be JSON")
                return
            record["server_time"] = datetime.datetime.now().isoformat(timespec="seconds")
            os.makedirs(LOG_DIR, exist_ok=True)
            fname = datetime.datetime.now().strftime("akin-%Y%m%d") + ".jsonl"
            with open(os.path.join(LOG_DIR, fname), "a", encoding="utf-8") as f:
                f.write(json.dumps(record, ensure_ascii=False) + "\n")
            self._reply_json({"logged": True})
            print("  [log] Q:", str(record.get("q", ""))[:80])
            return

        self.send_error(404, "Unknown endpoint")

    def log_message(self, fmt, *args):
        # quieter default logging: only non-200s and startup info
        if len(args) >= 2 and str(args[1]).startswith(("2", "3")):
            return
        super().log_message(fmt, *args)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    server = ThreadingHTTPServer(("0.0.0.0", port), AkinHandler)
    print("akin-assistant server running.")
    print("  Page:      http://localhost:%d/robot-assistant.html" % port)
    print("  Snapshots: ./%s/  (kept: newest %d)" % (SNAP_DIR, MAX_SNAPSHOTS))
    print("  Logs:      ./%s/akin-YYYYMMDD.jsonl" % LOG_DIR)
    print("  Stop with Ctrl+C")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
