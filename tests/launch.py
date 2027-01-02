"""Loopback + synthetic Windows clients; never opens a browser or messenger."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch
from urllib.request import urlopen

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import communications
import desktop


class Legacy(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("X-Jarvis-Server", "1")
        self.send_header("X-Jarvis-UI", "star05")
        self.end_headers()
        self.wfile.write(b"<html></html>")

    def log_message(self, *args):
        pass


@contextmanager
def serve(httpd):
    with httpd:
        runner = threading.Thread(target=httpd.serve_forever, args=(0.05,), daemon=True)
        runner.start()
        try:
            yield httpd
        finally:
            httpd.shutdown()
            runner.join(2)


class Startup(unittest.TestCase):
    def test_legacy_window_remains_open_and_current_service_is_reused(self):
        with serve(ThreadingHTTPServer((server.HOST, 0), Legacy)) as legacy:
            port = legacy.server_port
            with patch.object(server, "PORT", port), patch.object(server, "ALTERNATE_PORTS", (0,)):
                with self.assertRaisesRegex(RuntimeError, "旧版"):
                    server._select_server(port, allow_alternate=False)
                current, url = server._select_server(port, allow_alternate=True)
                with serve(current), patch.object(server, "ALTERNATE_PORTS", (current.server_port,)):
                    self.assertTrue(url.endswith("/star05/index.html"))
                    self.assertEqual(server._probe_ui(current.server_port), ("star05", server.SERVICE_VERSION))
                    self.assertEqual(server._select_server(port, allow_alternate=True), (None, url))
                    self.assertEqual(server._probe_ui(port), ("star05", None))
                    with patch.object(desktop, "snapshot", return_value={"apps": []}), \
                            patch.object(communications, "snapshot", return_value={}), \
                            patch.object(server.brain, "available", return_value=False), \
                            urlopen(current.origin + "/api/status", timeout=3) as response:
                        info = json.load(response)
                        self.assertTrue(info["service"]["alternate"])
                        self.assertEqual(info["service"]["primaryPort"], port)
        # The old server has now gone idle. Prefer its origin on the next launch.
        primary, url = server._select_server(port, allow_alternate=True)
        with serve(primary):
            self.assertFalse(primary.alternate)
            self.assertEqual(primary.server_port, port)
            self.assertEqual(server._select_server(port, allow_alternate=True), (None, url))


@unittest.skipUnless(os.name == "nt", "Win32 application handling")
class Communication(unittest.TestCase):
    def setUp(self):
        def mock(obj, key, **options):
            replacement = patch.object(obj, key, **options)
            self.addCleanup(replacement.stop)
            return replacement.start()
        self.launch = mock(os, "startfile")
        self.launcher = mock(communications, "_launcher", return_value=r"C:\Test\Weixin.exe")
        self.running = mock(communications, "_running", return_value={"wechat": {111}, "qq": set()})
        self.apps = mock(desktop, "_apps", return_value=[])
        self.focus = mock(desktop, "focus_app", return_value=False)
        self.unread = mock(communications, "_select_unread", return_value=False)
        self.tray = mock(communications, "_restore_tray", return_value=False)
        mock(communications.time, "sleep")

    def test_cold_launch_checks_actual_window(self):
        self.running.side_effect = [{"qq": set()}, {"qq": {123}}]
        self.launcher.return_value = r"C:\Test\QQ.exe"
        self.apps.return_value = [{"pid": 123, "active": True}]
        self.assertTrue(communications.open_channel("qq", "chat")["ok"])
        self.launch.assert_called_once_with(r"C:\Test\QQ.exe", cwd=r"C:\Test")
        self.unread.assert_not_called()

    def test_active_and_tray_are_not_relaunched(self):
        self.apps.return_value = [{"pid": 111}]
        self.focus.return_value = True
        self.assertTrue(communications.open_channel("wechat", "chat")["ok"])
        self.unread.assert_called_once()
        self.apps.return_value = []
        self.tray.return_value = True
        self.assertTrue(communications.open_channel("wechat", "chat")["ok"])
        self.tray.assert_called_once_with("wechat", {111})
        self.launch.assert_not_called()

    def test_failed_foreground_request_uses_client_reactivation(self):
        self.apps.return_value = [{"pid": 111}]
        self.focus.side_effect = [False, True]
        self.assertTrue(communications.open_channel("wechat", "chat")["ok"])
        self.launch.assert_called_once()
        self.unread.assert_not_called()

    def test_unverified_launch_is_not_success(self):
        with patch.object(communications.time, "monotonic", side_effect=[0, 1, 5]):
            result = communications.open_channel("wechat", "chat")
        self.assertFalse(result["ok"])
        self.assertIn("后台", result["message"])
        self.launch.assert_called_once()

    def test_reject_unknown_channel_or_action(self):
        for channel, target in (("other", "chat"), ("wechat", "other"), ("x", "other")):
            self.assertFalse(communications.open_channel(channel, target)["ok"])
        self.launch.assert_not_called()
        self.focus.assert_not_called()


@unittest.skipUnless(os.name == "nt", "Win32 application handling")
class Windows(unittest.TestCase):
    def test_deferred_restore_and_pid_change(self):
        with patch.object(desktop, "_window_pid", return_value=111) as pid, \
                patch.object(desktop, "_is_app_window", return_value=True), \
                patch.object(desktop, "_foreground", side_effect=[0, 100]), \
                patch.object(desktop, "_show") as show, patch.object(desktop, "_focus") as focus, \
                patch.object(desktop, "_position"), patch.object(desktop.time, "sleep"), \
                patch.object(desktop, "_minimized", side_effect=[True, True, False, False, False, False, False, False]), \
                patch.object(desktop, "_visible", return_value=True):
            self.assertTrue(desktop._activate(100, 111))
            show.assert_called_once_with(100, 9)
            pid.return_value = 112
            self.assertFalse(desktop._activate(100, 111))
            focus.assert_called_once_with(100)

    def test_hidden_window_must_match_the_requested_main_window(self):
        def enum(callback, _):
            callback(901, 0)
            callback(902, 0)
            return True

        def class_name(hwnd, buffer, _):
            buffer.value = "Qt51514QWindowIcon" if hwnd == 901 else "Other"
            return len(buffer.value)
        with patch.object(desktop, "_enum", side_effect=enum), \
                patch.object(desktop, "_class", side_effect=class_name), \
                patch.object(desktop, "_visible", return_value=False), \
                patch.object(desktop, "_window_pid", return_value=111), \
                patch.object(desktop, "_is_app_window", return_value=True), \
                patch.object(communications, "_find", return_value=901) as find, \
                patch.object(desktop, "_activate", return_value=True) as activate:
            self.assertFalse(communications._restore_tray("wechat", {222}))
            self.assertFalse(communications._restore_tray("qq", {111}))
            self.assertTrue(communications._restore_tray("wechat", {111}))
            find.return_value = None
            self.assertFalse(communications._restore_tray("wechat", {111}))
            activate.assert_called_once_with(901, 111, restore_hidden=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
