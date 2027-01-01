"""No external speech provider, real credentials or playback required."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from importlib.util import find_spec
import json
import os
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import narrator
import offline_voice


@unittest.skipUnless(find_spec("numpy"), "Run with the optional offline voice environment")
class OfflineNarration(unittest.TestCase):
    def test_short_names_recover_at_lower_speed(self):
        # ZipVoice can return empty samples, silence, or a clipped name at high speed.
        for first in ([], [0.] * 1500, [.1] * 400):
            speeds = []

            def generate(text, config):
                speeds.append(config.speed)
                samples = first if config.speed >= 1 else [.1] * 1600
                return SimpleNamespace(samples=samples, sample_rate=1000)

            config = SimpleNamespace(speed=1.2, num_steps=4)
            samples, rate = offline_voice._synthesize(SimpleNamespace(generate=generate),
                                                      "OpenAI、Anthropic.", config, "en")
            self.assertEqual((len(samples), rate), (1600, 1000))
            self.assertEqual(len(speeds), 2)
            self.assertEqual(speeds[0], 1.2)
            self.assertLess(speeds[1], 1)

    def test_persistent_silence_never_becomes_a_successful_clip(self):
        engine = SimpleNamespace(generate=lambda *_: SimpleNamespace(samples=[], sample_rate=24000))
        with self.assertRaisesRegex(ValueError, "有效语音"):
            offline_voice._synthesize(engine, "测试。", SimpleNamespace(speed=.8, num_steps=4), "zh")


class LocalVoice(BaseHTTPRequestHandler):
    def do_POST(self):
        self.server.calls.append((self.path, self.headers.get("Authorization"),
                                  json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
        self.send_response(self.server.status)
        self.send_header("Location", "/redirect")
        self.end_headers()
        self.wfile.write(self.server.clip)

    def log_message(self, *args):
        pass


class Narration(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(("127.0.0.1", 0), LocalVoice)
        self.server.calls, self.server.status, self.server.clip = [], 200, b"ID3-test"
        threading.Thread(target=self.server.serve_forever, args=(.02,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.enterContext(patch.dict(os.environ, {
            "JARVIS_TTS_URL": f"http://127.0.0.1:{self.server.server_port}/v1/audio/speech",
            "JARVIS_TTS_MODEL": "example", "JARVIS_TTS_VOICES": "one, two,one",
            "JARVIS_TTS_KEY": "mock-only"}))
        self.request = dict(allow=True, endpoint=narrator.catalog()["endpoint"],
                            voice="two", text="测试示例。", rate=1.1)

    def test_silent_discovery_and_destination_binding(self):
        cat = narrator.catalog()
        self.assertEqual(cat["voices"], ["one", "two"])
        self.assertNotIn("mock-only", str(cat))
        for bad in [dict(allow=False), dict(allow=1), dict(voice="missing"),
                    dict(text=""), dict(text="a"*1201), dict(rate=2), dict(rate=True)]:
            with self.assertRaises(ValueError):
                narrator.render({**self.request, **bad})
        os.environ["JARVIS_TTS_MODEL"] = "changed"
        with self.assertRaises(ValueError):
            narrator.render(self.request)
        for url in ["", "http://external.example/speech", "https://example.org/speech?key=invalid"]:
            os.environ["JARVIS_TTS_URL"] = url
            self.assertFalse(narrator.catalog()["available"])
        self.assertFalse(self.server.calls)

    def test_handoff(self):
        self.assertEqual(narrator.render(self.request), self.server.clip)
        self.assertEqual(self.server.calls, [("/v1/audio/speech", "Bearer mock-only", {
            "model": "example", "voice": "two", "input": "测试示例。",
            "response_format": "mp3", "speed": 1.1})])

    def test_no_redirect_or_response_details(self):
        self.server.clip = b'{"error":"PRIVATE_DETAIL"}'
        for status in (302, 401, 429, 500, 200):
            self.server.status = status
            with self.assertRaises(ValueError) as err:
                narrator.render(self.request)
            self.assertNotIn("PRIVATE_DETAIL", str(err.exception))
        self.assertEqual(len(self.server.calls), 5)


if __name__ == "__main__":
    unittest.main()
