"""Select installed CLI programs and restrict them to text-only conversations."""
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess


NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def executable(agent):
    if agent == "dsh" and os.name == "nt":
        # Avoid cmd.exe (command expansion and orphan subprocesses on cancel).
        shim = shutil.which("dsh.cmd")
        if shim and len(Path(shim).parents) >= 5:
            root = Path(shim).parents[4]
            exe = root / "DeepSeek Harness.exe"
            if exe.is_file() and (root / "resources/app.asar").is_file():
                return str(exe)
        return None
    direct = shutil.which(agent + (".exe" if os.name == "nt" else ""))
    if direct:
        if agent == "claude" and os.name == "nt":
            # The small Bun shim launches a detached Claude process that can
            # keep sending requests after the shim is killed on cancellation.
            bun = Path(direct).parent.parent
            if bun.name.lower() == ".bun":
                arch = "arm64" if platform.machine().lower() == "arm64" else "x64"
                native = bun / f"install/global/node_modules/@anthropic-ai/claude-code-win32-{arch}/claude.exe"
                if native.is_file():
                    return str(native)
        return direct
    if agent == "codex" and os.name == "nt" and os.getenv("APPDATA"):
        npm = Path(os.environ["APPDATA"]) / "npm/node_modules/@openai"
        for base in (npm / "codex/node_modules/@openai", npm):
            for binary in base.glob("codex-win32-*/vendor/*/bin/codex.exe"):
                if binary.is_file():
                    return str(binary)
    return None


def _codex_settings():
    """Only the model, model catalog path and MCP section names are needed."""
    root = Path(os.getenv("CODEX_HOME") or Path.home() / ".codex")
    settings, servers = {}, set()
    try:
        with (root / "config.toml").open(encoding="utf-8-sig") as config:
            top = True
            for line in config:
                if line.lstrip().startswith("["):
                    top = False
                if top:
                    field = re.match(r"""^\s*(model|model_catalog_json)\s*=\s*["']([^'"]+)["']""", line)
                    if field:
                        settings[field[1]] = field[2]
                section = re.match(r"""^\s*\[mcp_servers\.["']?([a-zA-Z0-9_-]+)["']?[.\]]""", line)
                if section:
                    servers.add(section[1])
    except (OSError, UnicodeError):
        pass
    return root, settings, servers


def _text_model(name):
    return (isinstance(name, str) and re.fullmatch(r"[\w][\w./:+-]{0,119}", name)
            and not re.search(r"image|nano-banana|embedding|audio|sora", name, re.I))


def codex_models():
    """Map selectable slugs to their catalog entries; never expose raw entries."""
    root, config, _ = _codex_settings()
    paths = [root / name for name in ("model-router/models.json", "models-merged.json", "models_cache.json")]
    if config.get("model_catalog_json"):
        paths.insert(0, root / config["model_catalog_json"])
    default = config.get("model", "")
    models = {default: {}} if _text_model(default) else {}
    for path in paths:
        try:
            if not path.resolve().is_relative_to(root.resolve()) or path.stat().st_size > 12_000_000:
                continue
            entries = json.loads(path.read_bytes())["models"]
            for entry in entries:
                slug = entry.get("slug")
                if entry.get("visibility", "list") == "list" and _text_model(slug):
                    models[slug] = entry
            if entries:
                break
        except (ValueError, OSError, KeyError, TypeError, AttributeError, RuntimeError):
            continue
    return models, default if default in models else ""


def catalog():
    codex, default = codex_models()
    choices = [
        ("codex", "Codex", list(codex), default, "原生会话沿用全局指令；临时问答独立运行。"),
        ("claude", "Claude Code", ["sonnet", "opus", "haiku", "fable"], "",
         "沿用 Claude Code 登录；可用的模型取决于当前账户。"),
        ("dsh", "DSH", ["deepseek-flash", "deepseek-v4-pro"], "deepseek-flash",
         "需在启动环境设置 DEEPSEEK_API_KEY。每步完成后显示正文。"),
    ]
    text_only = [name for name, spec in codex.items()
                 if spec.get("input_modalities") and "image" not in spec["input_modalities"]]
    return [dict(id=key, name=name, models=models, default=default_model,
                 available=bool(executable(key)), native=True, note=note,
                 images=key in ("codex", "claude"), textOnly=text_only if key == "codex" else [])
            for key, name, models, default_model, note in choices]


def _text_catalog(exe, scratch, root, config):
    # Some model profiles enable patching and subagents independently of
    # feature flags. Never edit the user's catalog or change model routing.
    if config.get("model_catalog_json"):
        path = root / config["model_catalog_json"]
        if path.stat().st_size > 12_000_000:
            raise ValueError("Unsupported catalog size")
        raw = path.read_bytes()
    else:
        raw = subprocess.check_output(
            [exe, "debug", "models", "--bundled"], cwd=scratch, timeout=8,
            creationflags=NO_WINDOW, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
        )
    models = json.loads(raw)["models"]
    for item in models:
        item.update(shell_type="disabled", apply_patch_tool_type=None, experimental_supported_tools=[],
                    supports_search_tool=False, node_repl_disabled=True, tool_mode=None,
                    multi_agent_version=None, use_responses_lite=False)
    target = scratch / "text-models.json"
    target.write_text(json.dumps({"models": models}, ensure_ascii=False), encoding="utf-8")
    return target


def codex_command(exe, persistent, scratch):
    args = [exe, "app-server", "--stdio"]
    disabled = ["hooks", "apps", "plugins"]
    servers = set()
    if persistent:
        # Native threads reject isolatedDynamicTools. Disable host tools and
        # each named MCP explicitly: mcp_servers={} alone merges old entries.
        disabled += ["shell_tool", "sleep_tool", "multi_agent", "multi_agent_v2",
                     "goals", "view_image", "image_generation", "code_mode",
                     "computer_use", "browser_use", "memories"]
        args += ["--enable", "skip_host_skill_discovery", "-c", 'web_search="disabled"',
                 "-c", "project_doc_max_bytes=0"]
        root, config, servers = _codex_settings()
        profile = _text_catalog(exe, scratch, root, config)
        args += ["-c", "model_catalog_json=" + json.dumps(profile.as_posix(), ensure_ascii=False)]
        for name in sorted(servers):
            args += ["-c", f"mcp_servers.{name}.enabled=false"]
    for feature in disabled:
        args += ["--disable", feature]
    return args, servers


def claude_command(exe, instructions, model, session_id, resume, *, images=False):
    args = [exe, "-p", "--verbose", "--output-format", "stream-json",
            "--input-format", "stream-json" if images else "text", "--include-partial-messages",
            "--safe-mode", "--tools", "", "--disallowedTools", "mcp__*",
            "--strict-mcp-config", "--permission-mode", "dontAsk",
            "--permission-prompts", "none", "--disable-slash-commands",
            "--no-chrome", "--system-prompt", instructions, "--system-prompt-snapshot", "off"]
    if model:
        args += ["--model", model]
    if resume:
        args += ["--resume", resume]
    elif session_id:
        args += ["--session-id", session_id]
    else:
        args += ["--no-session-persistence"]
    return args


# Fresh shipped profile in a private DSH_HOME. Only services needed for text
# and session replay are mounted. In particular no tool providers, user plugins,
# web, filesystem, subprocesses, auto-title model, MCP, telemetry or commands.
_DSH_SERVICES = set("""
    timer llm deepseek-llm-api-extensions session session-log-deepseek typert
    typert-loader session-title agent agent-default-model llm-retry
    session-persistence-jsonl session-query-sqlite session-projection storage
    storage-json storage-domain token-meter tools system-prompt agent-loop
    llm-deepseek headless-startup headless-runner
""".split())


def dsh_command(exe, instructions, model, persistent, resume, scratch):
    env = dict(os.environ, DSH_HOME=str(scratch), DSH_PERMISSION_MODE="read-only")
    args = [exe]
    if os.name == "nt":
        env["ELECTRON_RUN_AS_NODE"] = "1"
        host = Path(exe).parent / "resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js"
        args += ["--expose-internals", str(host)]
    args += ["--profile", "headless"]
    # Use the installed bundle's public default manifest, never a user dump.
    manifest = subprocess.check_output(
        args + ["--dump-default-config"], cwd=scratch, env=env, timeout=8,
        creationflags=NO_WINDOW, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
    ).decode("utf-8")
    ids = re.findall(r"^- id: ([a-z0-9-]+)\s*$", manifest, re.M)
    if not _DSH_SERVICES.issubset(ids) or len(ids) != len(re.findall(r"^- ", manifest, re.M)):
        raise ValueError("Unsupported DSH profile")
    patches = [dict(id=key, disabled=True) for key in ids if key not in _DSH_SERVICES]
    patches.append(dict(id="system-prompt", config=dict(
        includeHarnessIdentity=False, includeRuntimeContext=False, personaPrefix=instructions)))
    if model:
        patches.append(dict(id="agent-default-model", config=dict(provider="deepseek-official", model=model)))
    if persistent:
        root = Path(os.getenv("DSH_HOME") or Path.home() / ".dsh")
        patches.append(dict(id="session-persistence-jsonl", config=dict(root=str(root / "sessions"))))
    patch = scratch / "text.yml"
    patch.write_text(json.dumps(patches, ensure_ascii=False), encoding="utf-8")
    args += ["--patch", str(patch), "--json"]
    if resume:
        args += ["--session-id", resume]
    return args + ["-"], env
