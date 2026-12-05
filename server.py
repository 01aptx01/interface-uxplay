#!/usr/bin/env python3
"""Small loopback-only web controller for the locally installed UxPlay."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
import re
import signal
import subprocess
import sys
import threading
import webbrowser
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit


HOST = "127.0.0.1"
PORT = 8765
BASE = f"http://{HOST}:{PORT}"
DEV_ORIGINS = {"http://localhost:3000", "http://127.0.0.1:3000"}
WEB_ORIGINS = DEV_ORIGINS | {BASE}
UXPLAY = Path.home() / ".local/bin/uxplay"
process = None
process_lock = threading.Lock()
last_error = None
last_error_fields = []

MACOS_UNSUPPORTED = {
    "-fs": "ใช้ไม่ได้บน macOS: ตัวเลือกเต็มจอรองรับเฉพาะ X11, Wayland, VAAPI, D3D หรือ KMS",
    "-v4l2": "ใช้ไม่ได้บน macOS: Video4Linux2 รองรับเฉพาะ Linux",
    "-bt709": "ไม่รองรับบน Mac: ตัวเลือกนี้ใช้กับ Raspberry Pi ที่ใช้ Video4Linux2",
    "-rpi": "โปรไฟล์นี้ใช้สำหรับ Raspberry Pi เท่านั้น",
}
PIPELINE_FLAGS = {"-vs", "-vd", "-vc", "-vp", "-as", "-vrtp", "-artp", "-h265"}


def uxplay_pids():
    result = subprocess.run(["pgrep", "-x", "-u", str(os.getuid()), "uxplay"], capture_output=True, text=True)
    if result.returncode not in (0, 1):
        return []
    return [int(value) for value in result.stdout.split() if value.isdigit()]


def is_running():
    return (process is not None and process.poll() is None) or bool(uxplay_pids())


def validate_platform_options(entries):
    if sys.platform != "darwin":
        return []
    errors = []
    for entry in entries:
        flag = entry.get("flag")
        values = entry.get("values", [])
        if flag in MACOS_UNSUPPORTED and (flag != "-rpi" or values):
            errors.append({"flag": flag, "message": MACOS_UNSUPPORTED[flag]})
    return errors


def output_looks_like_error(line):
    text = line.lower()
    return any(marker in text for marker in (
        "error", "failed", "no element", "could not", "not found",
        "unable", "invalid", "cannot", "can't", "aborting",
    ))


def summarize_output(lines):
    useful = [line.strip() for line in lines if output_looks_like_error(line)]
    if not useful:
        useful = [line.strip() for line in lines if line.strip()][-5:]
    summary = " | ".join(useful[-5:]) or "No diagnostic output was produced."
    summary = re.sub(r"(?i)(pin\s*(?:=|:)\s*)\d{4}", r"\1••••", summary)
    return summary[:1200]


def infer_error_fields(lines, used_flags):
    text = "\n".join(lines).lower()
    reported = set(re.findall(r"(?<![a-z0-9])-[a-z0-9]+", text))
    matches = [flag for flag in used_flags if flag.lower() in reported]
    if matches:
        return [{"flag": flag, "message": summarize_output(lines)} for flag in matches]
    if any(marker in text for marker in ("no element", "missing plugin", "could not create", "could not link", "not found")):
        matches = [flag for flag in used_flags if flag in PIPELINE_FLAGS]
    elif any(marker in text for marker in ("bind", "port", "address already in use")):
        matches = [flag for flag in used_flags if flag == "-p"]
    elif any(marker in text for marker in ("h265", "hvc1", "hev1", "hevc")):
        matches = [flag for flag in used_flags if flag == "-h265"]
    return [{"flag": flag, "message": summarize_output(lines)} for flag in matches]


def monitor_uxplay(child, used_flags, captured):
    global process, last_error, last_error_fields
    for raw_line in child.stdout:
        line = re.sub(r"\x1b\[[0-9;]*m", "", raw_line).strip()
        if not line:
            continue
        captured.append(line[:1000])
        if len(captured) > 120:
            del captured[:-120]
        print("[UxPlay] " + line, flush=True)
        if output_looks_like_error(line):
            with process_lock:
                if process is child:
                    last_error = {"error_code": "uxplay_runtime", "details": summarize_output(captured)}
                    last_error_fields = infer_error_fields(captured, used_flags)
    exit_code = child.wait()
    with process_lock:
        if process is child:
            process = None
            last_error = {
                "error_code": "uxplay_exit",
                "phase": "runtime",
                "exit_code": exit_code,
                "details": summarize_output(captured),
            }
            last_error_fields = infer_error_fields(captured, used_flags)


def stop_uxplay():
    global process, last_error, last_error_fields
    child = process
    process = None
    last_error = None
    last_error_fields = []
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
        origin = self.headers.get("Origin")
        if origin in WEB_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def serve_export(self):
        output_dir = (Path(__file__).parent / "out").resolve()
        relative_path = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
        target = (output_dir / relative_path).resolve()
        try:
            target.relative_to(output_dir)
        except ValueError:
            self.send_error(404)
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            self.send_error(404)
            return

        body = target.read_bytes()
        content_type, _ = mimetypes.guess_type(str(target))
        if content_type is None:
            content_type = "application/octet-stream"
        if content_type.startswith("text/") or content_type in {"application/javascript", "application/json"}:
            content_type += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if "/_next/static/" in self.path:
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin")
        if origin not in WEB_ORIGINS or self.headers.get("Host") != f"{HOST}:{PORT}":
            return self.send_json({"error": "คำขอไม่ถูกต้อง"}, 403)
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/status":
            with process_lock:
                running = is_running()
                error = last_error.copy() if last_error else None
                fields = list(last_error_fields)
            return self.send_json({"running": running, "platform": sys.platform, "error": error, "field_errors": fields})
        self.serve_export()

    def do_POST(self):
        global process, last_error, last_error_fields
        if self.headers.get("Origin") not in WEB_ORIGINS or self.headers.get("Host") != f"{HOST}:{PORT}":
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

        field_errors = validate_platform_options(entries)
        if field_errors:
            return self.send_json({"error": "การตั้งค่าบางรายการใช้ไม่ได้บน macOS", "field_errors": field_errors}, 400)

        with process_lock:
            if is_running():
                return self.send_json({"error": "UxPlay กำลังทำงานอยู่ หยุดตัวเดิมก่อนเปลี่ยนการตั้งค่า"}, 409)
            try:
                child = subprocess.Popen(
                    args,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                )
            except OSError as exc:
                process = None
                return self.send_json({"error": f"เปิด UxPlay ไม่สำเร็จ: {exc}"}, 500)
            process = child
            last_error = None
            last_error_fields = []
            captured = []
            used_flags = {entry["flag"] for entry in entries}
            monitor = threading.Thread(target=monitor_uxplay, args=(child, used_flags, captured), daemon=True)
            monitor.start()
        try:
            exit_code = child.wait(timeout=1.0)
        except subprocess.TimeoutExpired:
            return self.send_json({"running": True})
        monitor.join(timeout=0.3)
        with process_lock:
            if process is child:
                process = None
            details = summarize_output(captured)
            error_fields = infer_error_fields(captured, used_flags)
            last_error = {"error_code": "uxplay_exit", "phase": "start", "exit_code": exit_code, "details": details}
            last_error_fields = error_fields
        return self.send_json({"running": False, **last_error, "field_errors": error_fields}, 422)


def main():
    global process, last_error, last_error_fields
    if not UXPLAY.is_file():
        raise SystemExit(f"หา UxPlay ไม่พบที่ {UXPLAY}")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    if (Path(__file__).parent / "out" / "index.html").is_file():
        print(f"เปิดหน้า UxPlay Control ที่ {BASE}")
        threading.Timer(0.7, lambda: webbrowser.open(BASE)).start()
    else:
        print(f"UxPlay API พร้อมใช้งานที่ {BASE}; สร้างหน้าเว็บด้วย pnpm build")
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
            child = process
            process = None
            last_error = None
            last_error_fields = []
            if child is not None and child.poll() is None:
                child.terminate()


if __name__ == "__main__":
    main()
