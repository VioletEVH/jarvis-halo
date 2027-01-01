"""Read-only TREE details. Requests select names, never paths or file contents."""
import json
import os
from pathlib import Path
import re
import stat

import connectors


_AGENTS = {"codex": "Codex", "claude": "Claude Code", "dsh": "DSH"}
_ROOTS = {"codex": "CODEX_HOME", "claude": "CLAUDE_CONFIG_DIR", "dsh": "DSH_HOME"}
_MAX_TEXT = 50_000
_KEY = re.compile(r"[\w@][\w@.+ -]{0,159}")
_PRIVATE = re.compile(
    r"(?i)(?:api[_ -]?key|token|password|passwd|secret|credential|private[_ -]?key|"
    r"authorization|cookie|access[_ -]?key|auth[_ -]?key|密钥|密码|令牌)[\"'\x60\s]*[:=：]"
    r"|--(?:token|passw(?:or)?d|secret|api-key)\s+\S"
    r"|(?:bearer|basic)\s+[\w+/=-]{8,}|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{8,}"
    r"|[a-z]{1,12}://[^/\s:]+:[^/\s]+@|(?:[?&](?:key|sig|auth|code)=\S+)"
    r"|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\b[A-Za-z0-9_+/-]{48,}={0,2}\b"
)
_PEM = re.compile(r"-----BEGIN [^-]*KEY-----.*?(?:-----END [^-]*KEY-----|\Z)", re.S)


def _clean(value):
    if not isinstance(value, str):
        return ""
    text = _PEM.sub("〔已隐去〕", value)
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    output, block = [], False
    for line in text.splitlines():
        if block and (not line.strip() or line.startswith((" ", "\t"))):
            continue
        hidden = bool(_PRIVATE.search(line))
        block = hidden and line.rstrip().endswith((":", "|", ">"))
        output.append("〔已隐去〕" if hidden else line)
    return "\n".join(output).strip()


def _safe(path, directory=False):
    """Walk only from trusted roots; reject symlinks, junctions and hardlinked files."""
    try:
        info = path.lstat()
        if (getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
                or stat.S_ISLNK(info.st_mode)):
            return False
        if directory:
            return stat.S_ISDIR(info.st_mode)
        return stat.S_ISREG(info.st_mode) and info.st_nlink == 1
    except OSError:
        return False


def _folders(base):
    if _safe(base, True):
        for item in sorted(base.iterdir(), key=lambda p: p.name.casefold()):
            if _KEY.fullmatch(item.name) and not _PRIVATE.search(item.name) and _safe(item, True):
                yield item


def _base(agent):
    return Path(os.environ.get(_ROOTS[agent]) or Path.home() / ("." + agent))


def _linked_skill(link, trusted):
    # Read the link itself. An absolute target outside a known skills root
    # must not be followed, even to check whether it exists.
    try:
        target = os.readlink(link)
        if os.name == "nt":
            target = target.removeprefix("\\\\?\\")
        folder = Path(os.path.abspath(link.parent / target))
    except (OSError, ValueError):
        return None
    if (folder.parent in trusted and _KEY.fullmatch(folder.name)
            and not _PRIVATE.search(folder.name) and _safe(folder, True)
            and _safe(folder / "SKILL.md")):
        return folder
    return None


def _skills(agent):
    shared = Path.home() / ".agents"
    labels = {shared: "共享技能", **{_base(a): name for a, name in _AGENTS.items()}}
    trusted = {base / "skills": label for base, label in labels.items()
               if _safe(base, True) and _safe(base / "skills", True)}
    sources = [shared, _base(agent)] if agent == "codex" else [_base(agent)]
    for base in sources:
        root = base / "skills"
        if root not in trusted:
            continue
        for path in _folders(root / ".system"):
            if _safe(path / "SKILL.md"):
                yield path.name, (path, f"{trusted[root]} · skills/.system/{path.name}/SKILL.md")
        for item in root.iterdir():
            if not _KEY.fullmatch(item.name) or _PRIVATE.search(item.name):
                continue
            path = item if _safe(item, True) else _linked_skill(item, trusted)
            if path and _safe(path / "SKILL.md"):
                yield item.name, (path, f"{trusted[path.parent]} · skills/{path.name}/SKILL.md")


def _plugins(agent):
    root = _base(agent)
    base = root / "plugins"
    if not _safe(root, True) or not _safe(base, True):
        return
    if agent == "dsh":
        for folder in _folders(base):
            yield folder.name, (folder, "DSH · 本机插件")
        return
    # The store can contain usage statistics and user state. Only installed
    # packages in the cache are eligible, never private store JSON.
    for vendor in _folders(base / "cache"):
        for package in _folders(vendor):
            yield package.name, (package, f"{_AGENTS[agent]} · {vendor.name}")


def inventory(agent):
    return {"skills": sorted(dict(_skills(agent))), "plugins": sorted(dict(_plugins(agent)))}


def _read(path):
    if not _safe(path):
        return "", False
    with path.open(encoding="utf-8-sig", errors="replace") as stream:
        value = stream.read(_MAX_TEXT + 1)
    cleaned = _clean(value[:_MAX_TEXT])
    return cleaned[:_MAX_TEXT], max(len(value), len(cleaned)) > _MAX_TEXT


def _fact(label, value):
    return {"label": label, "value": _clean(value)[:250]}


def _detail(title, source, description, facts, sections, truncated=False):
    return {"title": _clean(title), "source": _clean(source), "description": _clean(description)[:900],
            "facts": [fact for fact in facts if fact["value"]], "sections": sections, "truncated": truncated}


def _references(folder):
    """Only list relative document names; no reference can be opened by the API."""
    pending = [folder / name for name in ("references", "docs", "examples")]
    names = []
    while pending and len(names) < 100:
        directory = pending.pop()
        if not _safe(directory, True):
            continue
        for child in sorted(directory.iterdir(), key=lambda p: p.name):
            if child.name.startswith(".") or _PRIVATE.search(child.name):
                continue
            relative = child.relative_to(folder)
            if _safe(child, True) and len(relative.parts) < 4:
                pending.append(child)
            elif child.suffix.lower() in (".md", ".txt", ".rst", ".pdf", ".mdx") and _safe(child):
                names.append(relative.as_posix())
                if len(names) == 100:
                    break
    return sorted(names)


def _skill(key, folder, source):
    text, cut = _read(folder / "SKILL.md")
    header = re.match(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|$)", text, re.S)
    metadata = header[1] if header else ""
    body = text[header.end():].strip() if header else text
    # Extract only simple descriptive fields. Don't evaluate YAML tags or imports.
    def field(label):
        match = re.search(r"^" + label + r":[ \t]*(.*(?:\n[ \t]+.*)*)", metadata, re.M)
        if not match:
            return ""
        return " ".join(match[1].strip("|>-+ \n\t\"'").split())
    refs = _references(folder)
    facts = [_fact("名称", field("name") or key), _fact("许可", field("license"))]
    sections = [{"title": "技能正文", "text": body or "本机没有可展示的技能正文。"}]
    if refs:
        sections.append({"title": "参考文件", "items": refs})
    return _detail(key, source, field("description"), facts, sections, cut or len(refs) >= 100)


def _manifest(folder, agent):
    if agent == "dsh":
        candidate = folder / "package.json"
    else:
        subdir = folder / ("." + agent + "-plugin")
        candidate = subdir / "plugin.json" if _safe(subdir, True) else folder / "plugin.json"
    if _safe(candidate) and candidate.stat().st_size <= 256_000:
        try:
            parsed = json.loads(candidate.read_bytes())
            if isinstance(parsed, dict):
                return parsed
        except (ValueError, RecursionError):
            pass
    return {}


def _package(agent, folder):
    candidates = [folder]
    if agent != "dsh":
        candidates.extend(sorted(_folders(folder), key=lambda p: p.stat().st_mtime, reverse=True))
    package = folder
    for candidate in candidates:
        manifest = _manifest(candidate, agent)
        if manifest:
            package = candidate
            break
    else:
        package = next((p for p in candidates if _safe(p / "README.md") or _safe(p / "skills", True)), folder)
    skills = {p.name: p for p in _folders(package / "skills") if _safe(p / "SKILL.md")}
    return package, manifest, skills


def _author(value):
    if isinstance(value, dict):
        value = value.get("name")
    # npm-style author strings can append an email and a homepage.
    name = re.split(r"[<(\n]|https?://", _clean(value), maxsplit=1)[0]
    return re.sub(r"\S+@\S+", "", name).strip(" ,;")


def _plugin(agent, key, folder, source):
    package, manifest, skills = _package(agent, folder)
    ui = manifest.get("interface")
    ui = ui if isinstance(ui, dict) else {}
    facts = [_fact("插件名", ui.get("displayName") or manifest.get("name") or key),
             _fact("版本", manifest.get("version") or "本机未提供"),
             _fact("作者", _author(manifest.get("author")) or _author(ui.get("developerName"))),
             _fact("类别", ui.get("category")), _fact("许可", manifest.get("license"))]
    modules = [label for field, label in (("mcpServers", "MCP 服务"), ("hooks", "事件钩子"),
               ("apps", "应用连接"), ("commands", "命令"), ("agents", "子助手")) if manifest.get(field)]
    capabilities = ui.get("capabilities")
    if isinstance(capabilities, list):
        modules.extend(_clean(x)[:80] for x in capabilities[:30] if isinstance(x, str))
    sections = []
    overview = _clean(ui.get("longDescription"))
    if overview or modules:
        sections.append({"title": "功能", "text": overview[:3000], "items": modules})
    if skills:
        sections.append({"title": "随附技能", "kind": "skills", "items": list(skills)[:100]})
    readme, cut = _read(package / "README.md")
    if not readme:
        readme, cut = _read(package / "README.zh-CN.md")
    if readme:
        sections.append({"title": "README", "text": readme})
    description = manifest.get("description") or ui.get("shortDescription")
    if not description and not sections:
        description = "本机目录没有可展示的插件说明或 README。"
    return _detail(key, source, description, facts, sections, cut or len(skills) > 100 or len(overview) > 3000)


# The CLI resolves these names at runtime. Do not infer a pinned version, a
# user's plan or a context limit from a name that may point to different models.
# https://code.claude.com/docs/en/model-config
# https://api-docs.deepseek.com/quick_start/pricing/
_ROLES = {
    "sonnet": "适合目标明确的日常任务，例如整理一段材料、改写文案或解释一段代码。",
    "opus": "适合多步分析和复杂编程，例如比较方案或梳理多个模块之间的关系。",
    "haiku": "适合简单、需要快速反馈的任务，例如分类、提取要点或短问答。",
    "fable": "适合需要较长时间推演的复杂问题，例如复核多项约束下的设计。",
    "deepseek-flash": "适合频繁的短问答、摘要和快速整理。",
    "deepseek-v4-pro": "适合较复杂的分析、推理和方案比较。",
}


def _tokens(number):
    return f"{number:,} tokens" if type(number) is int and 0 < number < 10**10 else ""


def _model(agent, key):
    if agent == "codex":
        models, default = connectors.codex_models()
        if key not in models:
            raise ValueError()
        item = models[key]
        source = "Codex · 本机模型目录"
        description = item.get("description") or _ROLES.get(key, "")
        facts = [_fact("显示名称", item.get("display_name")), _fact("标识", key)]
        modes = {"text": "文本", "image": "图像", "audio": "音频", "video": "视频"}
        inputs = item.get("input_modalities")
        if isinstance(inputs, list):
            facts.append(_fact("支持输入", "、".join(m for k, m in modes.items() if k in inputs)))
        window = _tokens(item.get("context_window"))
        maximum = _tokens(item.get("max_context_window"))
        facts.append(_fact("上下文", window or "目录未提供"))
        if maximum and maximum != window:
            facts.append(_fact("最大上下文", maximum))
        effective = item.get("effective_context_window_percent")
        if window and type(effective) is int and 0 < effective < 100:
            facts.append(_fact("有效比例", f"{effective}%"))
        reasoning = item.get("supported_reasoning_levels")
        levels = []
        if isinstance(reasoning, list):
            for level in reasoning:
                effort = level.get("effort") if isinstance(level, dict) else level
                if isinstance(effort, str) and re.fullmatch(r"[a-z_-]{1,24}", effort):
                    levels.append(effort)
        facts.extend([_fact("推理档位", " · ".join(levels) or "目录未提供"),
                      _fact("目录默认推理", item.get("default_reasoning_level"))])
        note = "JarvisHalo 使用纯文字问答，发送时指定 low 推理档位。实际可用窗口以当轮客户端报告为准。"
    else:
        client = next(entry for entry in connectors.catalog() if entry["id"] == agent)
        if key not in client["models"]:
            raise ValueError()
        source = _AGENTS[agent] + " · 客户端模型选项"
        default = client["default"]
        description = _ROLES.get(key, "")
        facts = [_fact("模型选项", key), _fact("上下文", "本机未提供固定上限"),
                 _fact("推理档位", "由客户端和模型决定")]
        if agent == "claude":
            note = "这是 Claude Code 的模型别名。实际版本取决于客户端和账户配置，窗口以当轮用量报告为准。"
        else:
            note = "使用 DeepSeek Harness 的文字模式，按步骤显示正文。客户端可能只返回本轮用量。"
    if default:
        facts.append(_fact("默认选项", "是" if key == default else "否"))
    sections = [{"title": "在 JarvisHalo 中使用", "text": note + " 看板不会让模型调用本机工具。"}]
    return _detail(key, source, description, facts, sections)


def detail(agent, section, key):
    if agent not in _AGENTS or not isinstance(key, str) or not 0 < len(key) <= 321:
        raise ValueError()
    if section == "pluginSkill":
        plugin, _, skill = key.partition("/")
        if not _KEY.fullmatch(plugin) or not _KEY.fullmatch(skill):
            raise ValueError()
        folder, source = dict(_plugins(agent))[plugin]
        _, _, skills = _package(agent, folder)
        if skill not in list(skills)[:100]:
            raise ValueError()
        return _skill(skill, skills[skill], f"{source} · {plugin} · skills/{skill}/SKILL.md")
    if section == "models":
        return _model(agent, key)
    if not _KEY.fullmatch(key):
        raise ValueError()
    if section == "skills":
        return _skill(key, *dict(_skills(agent))[key])
    if section == "plugins":
        return _plugin(agent, key, *dict(_plugins(agent))[key])
    raise ValueError()
