"""Only loopback requests and synthetic data. Run with python -B tests/service.py."""
from contextlib import closing
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import threading
import types
import unittest
import uuid

sys.dont_write_bytecode = True
work = Path(__file__).parent.resolve()
if __name__ != "__main__":
    raise unittest.SkipTest("Run this standalone script in a dedicated Python process.")
sandbox = TemporaryDirectory(prefix="service05-")
root = Path(sandbox.name)
home = root / "home"
data = root / "data"
home.mkdir()
os.environ.update(USERPROFILE=str(home), HOME=str(home), APPDATA=str(home / "roam"),
                  LOCALAPPDATA=str(home / "local"), CODEX_HOME=str(home / ".codex"),
                  DSH_HOME=str(home / ".dsh"), CLAUDE_CONFIG_DIR=str(home / ".claude"),
                  JARVIS_DATA_DIR=str(data))
assert Path.home().resolve() == home
sys.path.insert(0, str(work.parent))
for key in ("communications", "desktop", "live", "icons", "weather"):
    sys.modules[key] = types.ModuleType(key)
import brain
import connectors
import server
import workspace
assert workspace.ROOT == data and server.VERSION == "star05"


def write(path, value):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(value, encoding="utf-8")


def fixture():
    for agent in ("codex", "claude", "dsh"):
        base = home / ("." + agent)
        write(base / ("CLAUDE.md" if agent == "claude" else "AGENTS.md"), agent + " · 指令")
        skill = base / "skills" / ("skill-" + agent)
        write(skill / "SKILL.md", "---\nname: 示例\ndescription: >\n  多行\n  简介\n---\n"
              "## 用法\n提取关键词。\nAPI_KEY=hidden-body\nAuthorization: Bearer hidden-body")
        write(skill / "references/syntax.md", "hidden-body")
        plug = base / "plugins"
        if agent != "dsh":
            plug /= "cache/vendor"
        package = plug / ("plug-" + agent)
        if agent != "dsh":
            package /= "1.2.3"
        manifest = package / ("package.json" if agent == "dsh" else f".{agent}-plugin/plugin.json")
        write(manifest, json.dumps({"description": "插件说明", "version": "1.2.3", "scripts": "hidden-body",
              "author": ({"name": "示例作者", "email": "hidden-body@example.test"} if agent == "codex"
                         else "示例作者 <hidden-body@example.test>"),
              "interface": {"capabilities": ["编辑"]}, "mcpServers": {"demo": {"env": "hidden-body"}}}))
        write(package / "skills/attached/SKILL.md", "来自 " + agent + " 的随附技能\nTOKEN=hidden-body")
        write(package / "skills/attached/references/guide.md", "hidden-body")
        write(package / "README.md", "插件使用方法\npassword: hidden-body\nsecret: |\n  hidden-body\n"
              "-----BEGIN PRIVATE KEY-----\nhidden-body\n-----END PRIVATE KEY-----\n")
    codex = home / ".codex"
    write(codex / "config.toml", 'model = "demo-a"\nmodel_catalog_json = "list.json"\n')
    write(codex / "list.json", json.dumps({"models": [{"slug": "demo-a", "context_window": 8192,
          "supported_reasoning_levels": [{"effort": "low"}, {"effort": "high"}],
          "base_instructions": "hidden-body", "input_modalities": ["image", "text"]}, {"slug": "demo-b"},
          {"slug": "image-model"}, {"slug": "internal", "visibility": "hide"}]}))
    write(codex / "session_index.jsonl", '{"id":"one","thread_name":"旧名"}\n'
          'bad-json\n{"id":"one","thread_name":"新名","body":"hidden-body"}\n')
    write(home / ".claude/projects/test/123.jsonl",
          '{"role":"user","content":"hidden-body"}\n{"customTitle":"示例"}\n')
    (home / ".dsh/sessions/test/session-12345678-1234-1234-1234-123456789abc").mkdir(parents=True)


def uid():
    return str(uuid.uuid4())


calls = []
started, stopped = threading.Event(), threading.Event()


def fake_stream(prompt, cancel, assistant, **route):
    thread = route["resume"] or uid()
    calls.append((prompt, assistant, route.copy(), thread))
    yield {"stage": "正在思考"}
    if route["session"]:
        yield {"thread": thread}
    if prompt == "待取消":
        yield {"delta": "部分"}
        started.set()
        if cancel.wait(4):
            stopped.set()
        return
    if prompt == "模拟错误":
        yield {"delta": "不完整"}
        yield {"error": "中断", "retry": True}
        return
    yield {"delta": "测试"}
    yield {"delta": "成功"}
    yield {"usage": {"input": 4, "output": 2, "window": 1024}}


def post(path, body, *, status=200, origin=None):
    headers = {"Origin": origin or httpd.origin, "X-Jarvis": "1", "Content-Type": "application/json"}
    with closing(HTTPConnection(server.HOST, httpd.server_port, timeout=5)) as conn:
        conn.request("POST", "/api/" + path, json.dumps(body, ensure_ascii=False).encode(), headers)
        result = conn.getresponse()
        output = result.read().decode("utf-8")
        assert result.status == status, (path, result.status, output)
        assert "hidden-body" not in output
        if result.headers.get_content_type() == "application/x-ndjson":
            rows = [json.loads(r) for r in output.splitlines()]
            assert rows[-1] == {"done": True}
            return rows
        return json.loads(output)


def ask(session, parent="", resumed=False, **opts):
    body = dict(id=uid(), assistant="Selena", agent="codex", model="demo-a", session=session,
                parent=parent, prompt="含历史的完整问题", followup="仅追加", resume="不可采信")
    body.update(opts)
    rows = post("ask", body)
    assert rows[0] == {"native": bool(session), "resumed": resumed}, rows
    if body["prompt"] != "模拟错误":
        assert "".join(row.get("delta", "") for row in rows) == "测试成功"
        assert rows[-2]["usage"]["input"] == 4
    prompt, assistant, route, thread = calls[-1]
    assert prompt == (body["followup"] if resumed else body["prompt"])
    assert assistant == "Selena" and route["agent"] == body["agent"] and route["model"] == body["model"]
    assert route["session"] == session and bool(route["resume"]) == resumed
    assert route["resume"] != "不可采信"
    return body["id"], thread


class Service(unittest.TestCase):
    def test_agent_catalog_and_origin(self):
        entries = {e["id"]: e for e in post("agents", {})["items"]}
        self.assertEqual(set(entries), {"codex", "claude", "dsh"})
        self.assertEqual(entries["codex"]["models"], ["demo-a", "demo-b"])
        self.assertEqual(entries["codex"]["default"], "demo-a")
        self.assertIn("error", post("agents", {}, origin="http://invalid.test", status=403))

    def test_environment(self):
        for agent, title in (("codex", "新名"), ("claude", "示例"), ("dsh", "DSH · 12345678")):
            def env(section):
                return post("environment", dict(agent=agent, section=section))
            self.assertEqual(env("prompt")["text"], agent + " · 指令")
            self.assertEqual(env("sessions")["items"], [title])
            self.assertEqual(env("skills"), {"skills": ["skill-" + agent], "plugins": ["plug-" + agent]})
        self.assertIn("error", post("environment", dict(agent="unavailable", section="prompt")))

    def test_environment_detail(self):
        for agent, option in (("codex", "demo-a"), ("claude", "sonnet"), ("dsh", "deepseek-flash")):
            def detail(section, key):
                result = post("environment/detail", dict(agent=agent, section=section, key=key))
                self.assertEqual(result["title"], key)
                self.assertNotIn(str(home), str(result))
                self.assertFalse(result["truncated"])
                return result
            skill = detail("skills", "skill-" + agent)
            self.assertEqual(skill["description"], "多行 简介")
            self.assertIn("提取关键词。", skill["sections"][0]["text"])
            self.assertEqual(skill["sections"][1]["items"], ["references/syntax.md"])
            plugin = detail("plugins", "plug-" + agent)
            self.assertIn({"label": "版本", "value": "1.2.3"}, plugin["facts"])
            self.assertIn({"label": "作者", "value": "示例作者"}, plugin["facts"])
            self.assertIn("插件使用方法", str(plugin["sections"]))
            self.assertIn({"title": "随附技能", "kind": "skills", "items": ["attached"]}, plugin["sections"])
            skill = post("environment/detail", dict(agent=agent, section="pluginSkill",
                                                    key="plug-" + agent + "/attached"))
            self.assertEqual(skill["title"], "attached")
            self.assertIn("来自 " + agent + " 的随附技能", skill["sections"][0]["text"])
            self.assertEqual(skill["sections"][1]["items"], ["references/guide.md"])
            model = detail("models", option)
            self.assertTrue(model["sections"])
            if agent == "codex":
                self.assertIn("8,192 tokens", str(model["facts"]))
                self.assertIn("low · high", str(model["facts"]))
                self.assertIn("图像", str(model["facts"]))
            else:
                self.assertIn("本机未提供", str(model["facts"]))

    def test_detail_only_serves_indexed_items(self):
        blocked = [("skills", "../outside"), ("plugins", "test/file"), ("models", "internal"),
                   ("sessions", "新名"), ("prompt", "AGENTS.md"), ("skills", "uninstalled")]
        for section, key in blocked:
            body = dict(agent="codex", section=section, key=key)
            self.assertIn("error", post("environment/detail", body))
        body = dict(agent="codex", section="skills", key="skill-codex", path="AGENTS.md")
        self.assertIn("error", post("environment/detail", body))
        for key in ("plug-codex", "plug-codex/../attached", "../attached", "plug-dsh/attached",
                    "plug-codex/attached/SKILL.md", "plug-codex/skill-codex", "plug-codex\\attached"):
            self.assertIn("error", post("environment/detail", dict(agent="codex", section="pluginSkill", key=key)))
        folder = home / ".codex/skills"
        outside = root / "outside/SKILL.md"
        write(outside, "hidden-body")
        linked = folder / "test-link/SKILL.md"
        linked.parent.mkdir()
        linked.hardlink_to(outside)
        self.assertIn("error", post("environment/detail", dict(agent="codex", section="skills", key="test-link")))
        try:
            (folder / "test-dir").symlink_to(outside.parent, target_is_directory=True)
        except OSError:
            return  # Creating a symbolic link on Windows may require developer mode.
        self.assertIn("error", post("environment/detail", dict(agent="codex", section="skills", key="test-dir")))

    def test_shared_skill_links(self):
        shared = home / ".agents/skills"
        client = home / ".claude/skills"
        write(shared / "common/SKILL.md", "共用的资料")
        write(shared / "nested/extra/SKILL.md", "hidden-body")
        write(root / "untrusted/SKILL.md", "hidden-body")
        write(home / ".claude/plugins/store/usage-rows-queued.json", '{"state":"hidden-body"}')

        def link(src, dest):
            if os.name == "nt":
                import _winapi
                _winapi.CreateJunction(str(src), str(dest))
            else:
                dest.symlink_to(src, target_is_directory=True)
        link(shared / "common", client / "common")
        link(shared / "nested/extra", client / "nested")
        link(root / "untrusted", client / "outside")
        link(root / "untrusted", shared / "chain")
        link(shared / "chain", client / "indirect")
        plug = home / ".claude/plugins/cache/vendor/plug-claude/1.2.3/skills"
        link(shared / "common", plug / "shortcut")
        self.assertIn("error", post("environment/detail", dict(agent="claude", section="pluginSkill",
                                                              key="plug-claude/shortcut")))
        result = post("environment", dict(agent="claude", section="skills"))
        self.assertEqual(result["skills"], ["common", "skill-claude"])
        self.assertEqual(result["plugins"], ["plug-claude"])
        detail = post("environment/detail", dict(agent="claude", section="skills", key="common"))
        self.assertIn("共享技能", detail["source"])
        self.assertEqual(detail["sections"][0]["text"], "共用的资料")
        for key in ("nested", "outside", "indirect"):
            request = dict(agent="claude", section="skills", key=key)
            self.assertIn("error", post("environment/detail", request))

    def test_global_prompt_cap_and_redaction(self):
        alternate = root / "alternate-claude"
        previous = os.environ["CLAUDE_CONFIG_DIR"]
        os.environ["CLAUDE_CONFIG_DIR"] = str(alternate)
        try:
            path = alternate / "CLAUDE.md"
            write(path, "自定义指令\nAUTH_TOKEN=hidden-body\n" + "甲" * 51000)
            result = post("environment", dict(agent="claude", section="prompt"))
            self.assertTrue(result["truncated"])
            self.assertTrue(result["text"].startswith("自定义指令"))
            self.assertLessEqual(len(result["text"]), 50000)
            path.unlink()
            write(root / "unlisted.md", "hidden-body")
            path.hardlink_to(root / "unlisted.md")
            self.assertEqual(post("environment", dict(agent="claude", section="prompt"))["text"], "")
        finally:
            os.environ["CLAUDE_CONFIG_DIR"] = previous

    def test_persona_preserves_notes_and_rejects_stale_writes(self):
        def profile(action, **body):
            return post("profile", dict(action=action, **body))
        original = profile("read")
        self.assertEqual(original, dict(exists=False, revision="", profile={}))
        fields = dict(name="示例", age="28", hobbies="电影", experience="第一行\n第二行", honorific="ms")
        saved = profile("save", profile=fields, revision="")
        self.assertEqual(saved["profile"], fields)
        extra = "## 补充\n保留原文 **甲**。\n\n- 示例"
        markdown = data / "全局人设.md"
        # An older profile with user-written notes must survive a read/save round trip.
        legacy = markdown.read_text(encoding="utf-8").replace(workspace.MARK, workspace.LEGACY_MARK)
        markdown.write_text(legacy + extra + "\n", encoding="utf-8")
        conflict = profile("save", profile=fields, revision=saved["revision"])
        self.assertIn("更新", conflict["error"])
        self.assertIn("error", profile("clear", revision=saved["revision"]))
        reread = profile("read")
        self.assertEqual(reread["notes"], extra)
        self.assertEqual(reread["profile"], fields)
        self.assertIn(workspace.LEGACY_MARK, markdown.read_text(encoding="utf-8"))
        fields.update(hobbies="天文")
        result = profile("save", profile=fields, revision=reread["revision"])
        self.assertEqual((result["notes"], result["profile"]), (extra, fields))
        self.assertIn(workspace.MARK, markdown.read_text(encoding="utf-8"))
        self.assertIn("error", profile("save", profile={"age": "151"}, revision=result["revision"]))
        self.assertEqual(profile("read"), result)
        self.assertEqual(profile("clear", revision=result["revision"]), original)
        self.assertFalse(markdown.exists())

    def test_parent_resume_switch_agent_model_and_renew(self):
        session = uid()
        first, a = ask(session)
        second, b = ask(session, first, resumed=True)
        self.assertEqual(a, b)
        third, c = ask(session, second, model="demo-b")
        fourth, d = ask(session, third, resumed=True, model="demo-b")
        self.assertEqual(c, d)
        fifth, e = ask(session, fourth, renew=True, model="demo-b")
        sixth, f = ask(session, fifth, agent="claude", model="sonnet")
        seventh, g = ask(session, sixth, resumed=True, agent="claude", model="sonnet")
        self.assertEqual(f, g)
        _, h = ask(session, seventh)
        self.assertEqual(len({a, c, e, f, h}), 5)

    def test_temporary_and_failed_requests(self):
        session = uid()
        ok, thread = ask(session)
        before = set((data / "links").glob("*.json"))
        ask("", parent=ok)
        self.assertEqual(set((data / "links").glob("*.json")), before)
        ask(session, ok, resumed=True, prompt="模拟错误", followup="模拟错误")
        _, same = ask(session, ok, resumed=True)
        self.assertEqual(thread, same)
        count = len(calls)
        for opts in ({"agent": "bad"}, {"session": "wrong"}, {"model": "hidden"}):
            self.assertIn("error", post("ask", dict(id=uid(), prompt="无效", **opts), status=400))
        self.assertEqual(len(calls), count)

    def test_cancellation_and_concurrent_requests(self):
        session, ident = uid(), uid()
        received = []
        def pending():
            received.extend(post("ask", dict(id=ident, session=session, prompt="待取消", model="demo-a")))
        worker = threading.Thread(target=pending)
        worker.start()
        self.assertTrue(started.wait(2))
        result = post("ask", dict(id=uid(), session=session, prompt="重复"), status=409)
        self.assertTrue(result["retry"])
        self.assertEqual(post("cancel", dict(id=uid())), {"ok": False})
        self.assertEqual(post("cancel", dict(id=ident)), {"ok": True})
        worker.join(3)
        self.assertFalse(worker.is_alive())
        self.assertTrue(stopped.is_set())
        self.assertEqual(received[-1], {"done": True})
        self.assertEqual(post("cancel", dict(id=ident)), {"ok": False})
        ask(session, parent=ident, resumed=False)
        self.assertFalse(httpd.tasks or httpd.active_sessions)


if __name__ == "__main__":
    fixture()
    connectors.executable = lambda agent: "simulated-" + agent
    brain.stream = fake_stream
    with server.Server(0) as httpd:
        serving = threading.Thread(target=httpd.serve_forever, daemon=True)
        serving.start()
        try:
            print("Synthetic fixture:", root.name, flush=True)
            unittest.main(verbosity=2)
        finally:
            httpd.shutdown()
            serving.join(2)
            sandbox.cleanup()
