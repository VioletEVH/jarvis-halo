"""Loopback /api/ask → real pipes → local fake clients. No account or model calls."""
import base64
from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch


PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+cRZkAAAAASUVORK5CYII="
WEBP = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"
PROMPT = "问题：请比较两张图。\n文档摘录：第一季收入 33 万。"


def fixture_client(agent):
    def send(**packet):
        print(json.dumps(packet), flush=True)

    def receive(method):
        packet = json.loads(sys.stdin.buffer.readline())
        assert packet["method"] == method
        return packet.get("id"), packet["params"]

    if agent == "claude":
        line = sys.stdin.buffer.read()
        assert line.endswith(b"\n") and len(line.splitlines()) == 1
        record = json.loads(line)
        assert record["type"] == "user" and record["message"]["role"] == "user"
        first, second, question = record["message"]["content"]
        assert question == {"type": "text", "text": PROMPT}
        for block, image in ((first, PNG), (second, WEBP)):
            assert block["type"] == "image"
            source = block["source"]
            assert source["type"] == "base64"
            assert f"data:{source['media_type']};base64,{source['data']}" == image
        send(type="system", subtype="init", tools=[])
        send(type="stream_event", event={"type": "content_block_delta", "delta": {"type": "text_delta", "text": "OK"}})
        send(type="result", subtype="success", result="OK")
        return
    ident, _ = receive("initialize")
    send(id=ident, result={})
    receive("initialized")
    ident, start = receive("thread/start")
    assert start["model"] == "visual" and start["ephemeral"]
    send(id=ident, result=dict(thread=dict(id="t", ephemeral=True), isolatedDynamicTools=True,
                               approvalPolicy="never", sandbox=dict(type="readOnly")))
    ident, turn = receive("turn/start")
    question, first, second = turn["input"]
    assert question["type"] == "text" and question["text"] in (PROMPT, "取消")
    assert [first, second] == [{"type": "image", "url": PNG}, {"type": "image", "url": WEBP}]
    send(id=ident, result={"turn": {"id": "a"}})
    send(method="item/agentMessage/delta", params=dict(threadId="t", turnId="a", itemId="m", delta="OK"))
    if question["text"] == "取消":
        _, stop = receive("turn/interrupt")
        assert stop == {"threadId": "t", "turnId": "a"}
        return
    send(method="turn/completed", params=dict(threadId="t", turn=dict(id="a", status="completed")))


if __name__ == "__main__" and sys.argv[1:2] == ["--fixture"]:
    fixture_client(sys.argv[2])
    raise SystemExit(0)

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import brain
import connectors
import server


class Pictures(unittest.TestCase):
    def setUp(self):
        spawn = subprocess.Popen
        self.children = []

        def simulate(args, **kwargs):
            agent = args[0]
            self.assertIn(agent, ("codex", "claude"))
            self.assertNotIn("data:image", str(args))
            self.assertNotIn(PROMPT, str(args))
            if agent == "claude":
                self.assertEqual(args[args.index("--input-format") + 1], "stream-json")
                self.assertIn("--no-session-persistence", args)
            child = spawn([sys.executable, "-IBS", str(Path(__file__).resolve()), "--fixture", agent], **kwargs)
            self.children.append(child)
            return child

        models = {"visual": {"input_modalities": ["text", "image"]}, "plain": {"input_modalities": ["text"]}}
        self.enterContext(patch.object(connectors, "codex_models", return_value=(models, "plain")))
        for module in (brain, connectors):
            self.enterContext(patch.object(module, "executable", side_effect=lambda agent: agent))
        self.enterContext(patch.object(subprocess, "Popen", side_effect=simulate))
        self.http = self.enterContext(server.Server(0))
        threading.Thread(target=self.http.serve_forever, args=(0.03,), daemon=True).start()
        self.addCleanup(self.http.shutdown)

    def post(self, body, status=200, path="ask"):
        conn = HTTPConnection(server.HOST, self.http.server_port, timeout=5)
        self.addCleanup(conn.close)
        conn.request("POST", "/api/" + path, json.dumps({"id": "test", **body}), {
            "Content-Type": "application/json", "Origin": self.http.origin, "X-Jarvis": "1"})
        response = conn.getresponse()
        self.addCleanup(response.close)
        self.assertEqual(response.status, status)
        return response

    def test_mixed_images_and_document_text(self):
        for agent, model in (("codex", "visual"), ("claude", "sonnet")):
            with self.subTest(agent=agent):
                data = self.post(dict(agent=agent, model=model, images=[PNG, WEBP], prompt=PROMPT)).read()
                events = [json.loads(line) for line in data.splitlines()]
                self.assertEqual([item["delta"] for item in events if "delta" in item], ["OK"])
                self.assertEqual(events[-1], {"done": True})
                self.assertNotIn(b"base64", data)
                self.assertEqual(self.children[-1].poll(), 0)

    def test_cancel_active_image_turn(self):
        response = self.post(dict(model="visual", images=[PNG, WEBP], prompt="取消"))
        for line in response:
            if "delta" in json.loads(line):
                break
        self.assertTrue(json.loads(self.post({}, path="cancel").read())["ok"])
        self.assertEqual(json.loads(response.read()), {"done": True})
        self.assertEqual(self.children[0].poll(), 0)  # Mock exits cleanly only on turn/interrupt.

    def test_rejected_before_any_client_starts(self):
        for agent, model in (("dsh", ""), ("codex", "plain"), ("codex", "")):
            reply = self.post(dict(agent=agent, model=model, prompt=PROMPT, images=[PNG]), 400)
            self.assertIn("仅支持文字", json.loads(reply.read())["error"])
        oversize = "data:image/png;base64," + base64.b64encode(
            b"\x89PNG\r\n\x1a\n".ljust(4 * 1024 * 1024 + 1, b"x")).decode()
        for images in ([oversize], [PNG] * 7, [], [PNG.replace("png", "jpeg")],
                       ["data:image/png;base64,%%%"], ["https://example.invalid/test.png"]):
            reply = self.post(dict(model="visual", prompt=PROMPT, images=images), 400)
            self.assertIn("error", json.loads(reply.read()))
        self.assertFalse(self.children)


if __name__ == "__main__":
    unittest.main(verbosity=2)
