"""Jarvis local desktop server. Run with --serve for HTTP only."""

import argparse
import contextlib
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import select
import socket
import subprocess
import sys
import threading
import time
from urllib.parse import unquote
import webbrowser

import brain
import desktop
import live

try:
    import icons
except (ImportError, OSError):
    icons = None

try:
    import weather
except ImportError:
    weather = None

HOST, PORT = "127.0.0.1", 18471
UI = Path(__file__).resolve().parent / "ui"
PREVIOUS = {"classic": "01", "star02": "02", "star03": "03"}
VERSION = "star04"
STAR_ENTRY = f"/{VERSION}/index.html"
IDLE_SECONDS = 300
MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
    ".ico": "image/x-icon", ".png": "image/png", ".webp": "image/webp",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".avif": "image/avif",
    ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
    ".wav": "audio/wav", ".mp3": "audio/mpeg", ".webm": "video/webm",
}


def _json(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


class Server(ThreadingHTTPServer):
    allow_reuse_address = False

    def __init__(self, port=PORT):
        self.last_seen = time.monotonic()
        self.lock = threading.Lock()
        self.tasks = {}
        self.news_lock = threading.Lock()
        self.news_at = float("-inf")
        self.articles = []
        super().__init__((HOST, port), Handler)
        self.authority = f"{HOST}:{self.server_port}"
        self.origin = "http://" + self.authority
        self.timeout = 1

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def run(self):
        while self.tasks or time.monotonic() - self.last_seen < IDLE_SECONDS:
            self.handle_request()

    def news(self):
        # Several windows or rapid clicks share a refresh.
        with self.news_lock:
            if time.monotonic() - self.news_at >= 30:
                try:
                    self.articles = live.fetch()
                except Exception:
                    self.articles = []
                self.news_at = time.monotonic()
            return self.articles

    def handle_error(self, request, client_address):
        # Socket disconnects are routine. Never write URLs, prompts or local paths.
        pass


class Handler(BaseHTTPRequestHandler):
    server_version = "Jarvis"
    sys_version = ""
    timeout = 12

    def log_message(self, *args):
        pass

    def _headers(self, status, mime, size=None, *, location=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        if size is not None:
            self.send_header("Content-Length", str(size))
        if location:
            self.send_header("Location", location)
        self.send_header("Connection", "close")
        self.send_header("X-Jarvis-Server", "1")
        self.send_header("X-Jarvis-UI", VERSION)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def _reply(self, data, status=200, mime="application/json; charset=utf-8"):
        raw = data if isinstance(data, bytes) else _json(data)
        self._headers(status, mime, len(raw))
        self.wfile.write(raw)

    def _origin_ok(self):
        h = self.headers
        if h.get_all("Host") != [self.server.authority]:
            return False
        if h.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            return False
        origins = h.get_all("Origin")
        if self.command == "POST" or origins:
            if origins != [self.server.origin]:
                return False
        if self.command == "POST" and h.get_all("X-Jarvis") != ["1"]:
            return False
        return True

    def do_GET(self):
        if not self._origin_ok():
            return self._reply({"error": "请求来源不匹配。"}, 403)
        path = self.path.partition("?")[0]
        if path == "/api/status":
            self.server.last_seen = time.monotonic()
            return self._reply({**desktop.snapshot(), "codex": brain.available()})
        if found := re.fullmatch(r"/api/icon/([1-9][0-9]{0,9})", path):
            pid = int(found[1])
            if icons and any(app["pid"] == pid for app in desktop.snapshot()["apps"]):
                image = icons.image(pid)
                if image:
                    return self._reply(image, 200, "image/png")
            return self._reply({}, 404)
        return self._static(path)

    def _static(self, path):
        # Keep relative asset URLs under the selected UI. APIs always use /api/...
        root = UI
        alias, slash, remainder = path.removeprefix("/").partition("/")
        if alias == VERSION or alias in PREVIOUS:
            if not slash:
                destination = path + "/" + self.path[len(path):]
                return self._headers(307, "text/plain", 0, location=destination)
            if alias in PREVIOUS:
                # Optional sibling installations. A standalone checkout needs only its own ui/.
                root = UI.parent.parent / ("星环-" + PREVIOUS[alias]) / "ui"
            path = "/" + remainder
        rel = unquote(path[1:]) if path.startswith("/") else ""
        if path == "/":
            rel = "index.html"
        if any(c in rel for c in ("\\", ":", "\x00")) or any(
            not part or part.startswith(".") or part.endswith((" ", ".")) for part in rel.split("/")
        ):
            return self._reply({}, 404)
        try:
            target = (root / rel).resolve(strict=True)
            mime = MIME.get(target.suffix.lower())
            if not mime or not target.is_relative_to(root) or not target.is_file():
                return self._reply({}, 404)
            content = target.read_bytes()
        except (OSError, ValueError, RuntimeError):
            return self._reply({}, 404)
        self.server.last_seen = time.monotonic()
        self._reply(content, 200, mime)

    def do_POST(self):
        if not self._origin_ok():
            return self._reply({"error": "请求来源不匹配。"}, 403)
        if self.headers.get_content_type() != "application/json":
            return self._reply({"error": "请使用 JSON。"}, 415)
        lengths = self.headers.get_all("Content-Length", [])
        if (self.headers.get("Transfer-Encoding") or len(lengths) != 1
                or not re.fullmatch(r"[0-9]{1,7}", lengths[0]) or int(lengths[0]) > 524288):
            return self._reply({"error": "请求长度无效或内容过长。"}, 413)
        try:
            data = json.loads(self.rfile.read(int(lengths[0])))
            if not isinstance(data, dict):
                raise ValueError()
        except (ValueError, RecursionError):
            return self._reply({"error": "请求格式无效。"}, 400)
        self.server.last_seen = time.monotonic()
        if self.path == "/api/news":
            return self._reply(self.server.news())
        if self.path == "/api/weather":
            city = data.get("city")
            if not isinstance(city, str) or not city.strip() or len(city) > 128:
                return self._reply({"error": "请输入城市名称。"})
            if weather is None:
                return self._reply({"error": "天气模块暂不可用，请重启 Jarvis。"})
            try:
                forecast = weather.lookup(city.strip())
            except Exception:
                forecast = {"error": "天气服务暂时没有响应，请稍后重试。"}
            return self._reply(forecast)
        if self.path == "/api/focus":
            return self._reply({"ok": desktop.focus_app(data.get("pid"))})
        if self.path not in ("/api/ask", "/api/cancel"):
            return self._reply({}, 404)
        ident = data.get("id")
        if not isinstance(ident, str) or not 1 <= len(ident.strip()) <= 128:
            return self._reply({"error": "需要有效的请求编号。"}, 400)
        if self.path == "/api/cancel":
            with self.server.lock:
                event = self.server.tasks.get(ident)
                if event:
                    event.set()
            return self._reply({"ok": event is not None})
        prompt = data.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 64000:
            return self._reply({"error": "请输入问题，内容最多 64000 字。"}, 400)
        assistant = data.get("assistant")
        if assistant is not None and assistant not in ("Selena", "Jarvis"):
            return self._reply({"error": "请选择 Selena 或 Jarvis。"}, 400)
        self._ask(ident, prompt, assistant)

    def _watch(self, cancel):
        # A browser may close the page without sending /cancel during a long turn.
        try:
            while not cancel.wait(0.4):
                if select.select([self.connection], [], [], 0)[0]:
                    if not self.connection.recv(1, socket.MSG_PEEK):
                        cancel.set()
                    return
        except (ValueError, OSError):
            cancel.set()

    def _ask(self, ident, prompt, assistant=None):
        cancel = threading.Event()
        with self.server.lock:
            admitted = ident not in self.server.tasks and len(self.server.tasks) < 3
            if admitted:
                self.server.tasks[ident] = cancel
        if not admitted:
            return self._reply({"error": "已有请求正在处理，请稍后重试。", "retry": True}, 409)

        def emit(data):
            self.wfile.write(_json(data) + b"\n")
            self.wfile.flush()

        try:
            self._headers(200, "application/x-ndjson; charset=utf-8")
            threading.Thread(target=self._watch, args=(cancel,), daemon=True).start()
            try:
                stream = brain.stream(prompt, cancel) if assistant is None else brain.stream(prompt, cancel, assistant)
                with contextlib.closing(stream) as records:
                    for item in records:
                        if cancel.is_set():
                            break
                        emit(item)
            except Exception:
                if not cancel.is_set():
                    emit({"error": "本次回答中断，请稍后重试。", "retry": True})
            emit({"done": True})
        except OSError:
            pass
        finally:
            cancel.set()
            with self.server.lock:
                self.server.last_seen = time.monotonic()
                self.server.tasks.pop(ident, None)


def _probe_ui(port, path):
    """Only reuse a Jarvis static page, never an unrelated listener."""
    with contextlib.closing(HTTPConnection(HOST, port, timeout=1.5)) as conn:
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            if (response.status == 200 and response.getheader("X-Jarvis-Server") == "1"
                    and response.headers.get_content_type() == "text/html" and response.read(65536)):
                return response.getheader("X-Jarvis-UI", "classic")
        except (OSError, ValueError, EOFError, HTTPException):
            pass
    return None


def _running_entry(port):
    version = _probe_ui(port, "/")
    if version == VERSION:
        return "/"
    if version in PREVIOUS:
        if _probe_ui(port, STAR_ENTRY):
            return STAR_ENTRY
        raise RuntimeError(
            f"星环 {PREVIOUS[version]} 正在运行，但这份副本缺少 ui\\star04\\index.html。\n"
            "请先保存草稿，再关闭所有 Jarvis 窗口，等任务结束并空闲 5 分钟后重新启动星环 04。"
        )
    raise RuntimeError(f"无法启动本机服务，请检查端口 {port} 是否被其他程序占用。")


def _open_app(url):
    if os.name == "nt":
        for rel in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"):
            for var in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
                root = os.getenv(var)
                if root and (Path(root) / rel).is_file():
                    try:
                        subprocess.Popen([str(Path(root) / rel), "--app=" + url, "--start-maximized"])
                        return
                    except OSError:
                        continue
    webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true", help="Start HTTP only.")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    try:
        server = Server(args.port)
    except OSError:
        try:
            entry = _running_entry(args.port)
        except RuntimeError as exc:
            if os.name == "nt" and not args.serve:
                import ctypes
                ctypes.windll.user32.MessageBoxW(None, str(exc), "Jarvis · 星环 04", 16)
            elif sys.stderr:
                print(str(exc), file=sys.stderr)
            raise SystemExit(1) from None
        if not args.serve:
            _open_app(f"http://{HOST}:{args.port}{entry}")
        return
    with server:
        if not args.serve:
            _open_app(server.origin + "/")
        with contextlib.suppress(KeyboardInterrupt):
            server.run()


if __name__ == "__main__":
    main()
