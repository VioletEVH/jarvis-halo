"""Local-only files for Star 05. No caller supplies a path or a native thread ID."""
from collections import deque
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading

ROOT = Path(os.environ.get("JARVIS_DATA_DIR") or
            Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local/share") / "JarvisHalo")
PERSONA = ROOT / "全局人设.md"
LOCK = threading.RLock()
MARK = "<!-- 星环 · 自由补充 -->"
FIELDS = {"name": ("姓名", 40), "age": ("年龄", 3), "honorific": ("称谓", 2),
          "hobbies": ("爱好", 160), "experience": ("经历", 3000)}
AGENTS = ("codex", "claude", "dsh")


def replace_file(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as tmp:
        tmp.write(text)
    try:
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def read_persona():
    if not PERSONA.exists():
        return {"exists": False, "profile": {}, "revision": ""}
    if PERSONA.stat().st_size > 131072:
        raise ValueError("人设文件超过 128 KB，请先在编辑器中精简。")
    text = PERSONA.read_text(encoding="utf-8-sig")
    fields, _, extra = text.partition(MARK)
    revision = hashlib.sha256(text.encode()).hexdigest()
    data = {}
    for key, (label, limit) in FIELDS.items():
        match = re.search(r"^## " + label + r"[ \t]*\n(.*?)(?=^## |\Z)", fields, re.M | re.S)
        data[key] = match[1].strip()[:limit] if match else ""
    data["honorific"] = "ms" if data["honorific"] == "女士" else "mr"
    return {"exists": True, "revision": revision, "profile": data,
            "notes": extra.strip() if MARK in text else text.strip()}


def persona(action, body):
    with LOCK:
        if action == "open":
            if not PERSONA.is_file():
                raise ValueError("请先保存个人信息。")
            subprocess.Popen(["notepad.exe", str(PERSONA)])
            return {"ok": True}
        current = read_persona()
        if action == "read":
            return current
        if current["revision"] != body.get("revision"):
            raise ValueError("文件已在别处更新。请重新读取人设，再保存。")
        if action == "clear":
            PERSONA.unlink(missing_ok=True)
            return read_persona()
        if action != "save" or not isinstance(body.get("profile"), dict):
            raise ValueError("人设操作无效。")
        lines = ["# 全局人设", "在下面各标题下填写。自定义的人设和表达习惯请写在文末标记之后。"]
        for key, (label, limit) in FIELDS.items():
            value = body["profile"].get(key, "")
            if not isinstance(value, str) or len(value) > limit or "\x00" in value:
                raise ValueError(label + "格式或长度不正确。")
            if key == "honorific":
                value = "女士" if value == "ms" else "先生"
            if key == "age" and value and not (value.isdecimal() and int(value) <= 150):
                raise ValueError("年龄应在 0 至 150 之间。")
            if MARK in value or re.search(r"^## ", value, re.M):
                raise ValueError("自定义 Markdown 标题请写在文件末尾的自由补充区。")
            lines.append("## " + label + "\n" + value.strip())
        lines.extend([MARK, current.get("notes", "")])
        content = "\n\n".join(lines) + "\n"
        if len(content.encode()) > 131072:
            raise ValueError("人设文件过长。")
        replace_file(PERSONA, content)
        return read_persona()


def _recent_titles(agent, root):
    titles = []
    if agent == "codex":
        index = root / "session_index.jsonl"
        if index.exists():
            with index.open("rb") as f:
                f.seek(max(0, index.stat().st_size - 256000))
                recent = deque(f, 360)
            seen = set()
            for row in reversed(recent):
                try:
                    item = json.loads(row)
                except (ValueError, UnicodeError):
                    continue
                if isinstance(item, dict) and item.get("id") not in seen and item.get("thread_name"):
                    seen.add(item["id"])
                    titles.append(str(item["thread_name"])[:110])
    elif agent == "claude":
        files = sorted((root / "projects").glob("*/*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True)
        for path in files[:60]:
            name = ""
            with path.open("rb") as f:
                for line in f.read(64000).splitlines():
                    if b'"customTitle"' not in line and b'"aiTitle"' not in line:
                        continue
                    try:
                        row = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(row, dict):
                        name = row.get("customTitle") or row.get("aiTitle") or name
            titles.append(str(name or "Claude · " + path.stem[:8])[:110])
    elif agent == "dsh":
        files = sorted((root / "sessions").glob("*/session-*"), key=lambda p: p.stat().st_mtime, reverse=True)
        titles = ["DSH · " + p.name[8:16] for p in files if p.is_dir()]
    return titles[:60]


def environment(agent, section):
    if agent not in AGENTS:
        raise ValueError("请选择可用的客户端。")
    root = Path.home() / ("." + agent)
    if agent == "codex":
        root = Path(os.environ.get("CODEX_HOME") or root)
    if section == "sessions":
        return {"items": _recent_titles(agent, root)}
    if section == "prompt":
        name = "CLAUDE.md" if agent == "claude" else "AGENTS.md"
        path = root / name
        prompt = ""
        if path.is_file():
            with path.open(encoding="utf-8-sig", errors="replace") as f:
                prompt = f.read(50001)
        return {"file": name, "text": prompt[:50000], "truncated": len(prompt) > 50000}
    skills = [root / "skills"]
    if agent == "codex":
        skills.append(Path.home() / ".agents/skills")
    names = {f.parent.name for folder in skills for glob in ("*/SKILL.md", ".system/*/SKILL.md")
             for f in folder.glob(glob)}
    plugins = root / "plugins"
    if agent == "codex":
        installed = {p.name for p in plugins.glob("cache/*/*") if p.is_dir()}
    elif agent == "claude":
        installed = {p.stem.rsplit("-", 1)[0] for p in plugins.glob("store/*.json")}
        installed.update(p.name for p in plugins.glob("cache/*/*") if p.is_dir())
    else:
        installed = {p.name for p in plugins.glob("*") if p.is_dir()}
    return {"skills": sorted(names), "plugins": sorted(installed)}


def link_file(agent, model, session):
    key = hashlib.sha256(json.dumps([agent, model, session]).encode()).hexdigest()
    return ROOT / "links" / (key + ".json")


def conversation(body, catalog):
    """Only resume a native thread previously established by this server."""
    agent = body.get("agent", "codex")
    model = body.get("model", "")
    session = body.get("session", "")
    entry = next((c for c in catalog if c["id"] == agent), None)
    if not entry or not entry["available"]:
        raise ValueError("当前客户端未安装或不可用。请在助手模块更换客户端。")
    if not isinstance(model, str) or (model and model not in entry["models"]):
        raise ValueError("所选模型当前不可用，请重新选择。")
    if not isinstance(session, str) or (session and not re.fullmatch(r"[0-9a-fA-F-]{32,36}", session)):
        raise ValueError("当前会话编号无效。")
    if session and not entry["native"]:
        raise ValueError("此客户端仅支持临时问答，请切换会话模式。")
    route = dict(agent=agent, model=model, session=session, resume="")
    if session and body.get("parent") and not body.get("renew"):
        path = link_file(agent, model, session)
        if path.is_file():
            link = json.loads(path.read_text(encoding="utf-8"))
            if link["last"] == body["parent"]:
                route["resume"] = link["thread"]
    return route


def remember(route, last, thread):
    if route["session"] and isinstance(thread, str) and 1 <= len(thread) <= 200:
        path = link_file(route["agent"], route["model"], route["session"])
        replace_file(path, json.dumps({"last": last, "thread": thread}))
