#!/usr/bin/env python3
"""Small loopback-only web controller for the locally installed UxPlay."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import signal
import subprocess
import threading
import webbrowser
import time
from pathlib import Path


HOST = "127.0.0.1"
PORT = 8765
BASE = f"http://{HOST}:{PORT}"
UXPLAY = Path.home() / ".local/bin/uxplay"
process = None
process_lock = threading.Lock()


def uxplay_pids():
    result = subprocess.run(["pgrep", "-x", "-u", str(os.getuid()), "uxplay"], capture_output=True, text=True)
    if result.returncode not in (0, 1):
        return []
    return [int(value) for value in result.stdout.split() if value.isdigit()]


def is_running():
    return (process is not None and process.poll() is None) or bool(uxplay_pids())


def stop_uxplay():
    global process
    child = process
    if child is not None and child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=3)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
    process = None
    pids = uxplay_pids()
    for pid in pids:
        try:
            os.kill(pid, signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            pass
    deadline = time.monotonic() + 2
    while pids and time.monotonic() < deadline:
        pids = [pid for pid in pids if os.path.exists(f"/proc/{pid}")]
        if os.uname().sysname == "Darwin":
            pids = uxplay_pids()
        if pids:
            time.sleep(0.1)
    for pid in pids:
        try:
            os.kill(pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print("[UxPlay Control] " + fmt % args)

    def send_json(self, data, code=200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/status":
            with process_lock:
                running = is_running()
            return self.send_json({"running": running})
        if self.path != "/":
            self.send_error(404)
            return
        page = (Path(__file__).parent / "index.html").read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def do_POST(self):
        global process
        if self.headers.get("Origin") != BASE or self.headers.get("Host") != f"{HOST}:{PORT}":
            return self.send_json({"error": "คำขอไม่ถูกต้อง"}, 403)
        if self.path == "/api/stop":
            with process_lock:
                stop_uxplay()
            return self.send_json({"running": False})
        if self.path != "/api/start":
            return self.send_json({"error": "ไม่พบคำสั่ง"}, 404)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length))
            entries = data.get("options", [])
            allowed = {
                "-n", "-nh", "-h265", "-mp4", "-hls", "-lang", "-slang",
                "-custom", "-rpi", "-scrsv", "-pin", "-p2p", "-reg", "-pw",
                "-vsync", "-async", "-db", "-taper", "-vol", "-s", "-o", "-fs",
                "-p", "-avdec", "-vp", "-vd", "-vc", "-vs", "-vrtp", "-v4l2",
                "-bt709", "-srgb", "-as", "-artp", "-al", "-ca", "-md", "-reset",
                "-nofreeze", "-nc", "-nohold", "-restrict", "-allow", "-block",
                "-FPSdata", "-fps", "-f", "-r", "-m", "-key", "-dacp", "-ble",
                "-d", "-vdmp", "-admp", "-rc",
            }
            if not isinstance(entries, list) or len(entries) > 100:
                raise ValueError("จำนวนตัวเลือกไม่ถูกต้อง")
            args = [str(UXPLAY)]
            for entry in entries:
                if not isinstance(entry, dict) or entry.get("flag") not in allowed:
                    raise ValueError("มีตัวเลือกที่ไม่รองรับ")
                values = entry.get("values", [])
                if not isinstance(values, list) or len(values) > 3:
                    raise ValueError("ค่าตัวเลือกไม่ถูกต้อง")
                args.append(entry["flag"])
                for value in values:
                    if not isinstance(value, str) or len(value) > 1000 or any(ord(ch) < 32 for ch in value):
                        raise ValueError("ค่าตัวเลือกไม่ถูกต้อง")
                    args.append(value)
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            return self.send_json({"error": str(exc) or "ข้อมูลไม่ถูกต้อง"}, 400)

        with process_lock:
            if is_running():
                return self.send_json({"error": "UxPlay กำลังทำงานอยู่ หยุดตัวเดิมก่อนเปลี่ยนการตั้งค่า"}, 409)
            try:
                process = subprocess.Popen(args)
            except OSError as exc:
                process = None
                return self.send_json({"error": f"เปิด UxPlay ไม่สำเร็จ: {exc}"}, 500)
        return self.send_json({"running": True})


def main():
    if not UXPLAY.is_file():
        raise SystemExit(f"หา UxPlay ไม่พบที่ {UXPLAY}")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"เปิดหน้า UxPlay Control ที่ {BASE}")
    threading.Timer(0.7, lambda: webbrowser.open(BASE)).start()
    def handle_terminate(_signum, _frame):
        threading.Thread(target=server.shutdown, daemon=True).start()
    signal.signal(signal.SIGTERM, handle_terminate)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        with process_lock:
            if process is not None and process.poll() is None:
                process.terminate()


if __name__ == "__main__":
    main()
