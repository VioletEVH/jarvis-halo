"""Jarvis → local Codex app-server, one isolated text-only turn per request.

Only the CLI handles the configured account. No shell, account-file access,
conversation store, or forwarding of app-server diagnostics to the browser.
"""
import json
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import threading
import time


def _executable():
    direct = shutil.which("codex.exe" if os.name == "nt" else "codex")
    if direct:
        return direct
    # npm's Windows shim is a .cmd file. Spawn the actual vendor binary so
    # a cancelled request cannot leave a node/cmd process attached to stdio.
    if os.name == "nt" and os.getenv("APPDATA"):
        npm = Path(os.environ["APPDATA"]) / "npm/node_modules/@openai"
        for base in (npm / "codex/node_modules/@openai", npm):
            for binary in base.glob("codex-win32-*/vendor/*/bin/codex.exe"):
                if binary.is_file():
                    return str(binary)
    return None


def available() -> bool:
    """Local executable detected; account access is verified only on a real turn."""
    return bool(_executable())


def _error(text, retry=True):
    return {"error": text, "retry": retry}


def _translate(detail):
    # Use the provider's detail only for classification, never as display text.
    msg = json.dumps(detail, ensure_ascii=False).lower()
    if re.search(r"余额不足|欠费|insufficient[_ -](?:balance|funds|credit)|balance is too low|out of credits|credit balance is too low", msg):
        return _error("模型服务账户余额不足，本次回答已暂停。请补充余额后重试。", False)
    if re.search(r"contextwindowexceeded|context[_ -]length|context window|too many tokens|上下文过长", msg):
        return _error("这段对话超出了模型能读取的长度。请精简内容或开启新对话。", False)
    if re.search(r"usagelimitexceeded|insufficient_quota|quota exceeded|usage limit|额度用尽|配额不足", msg):
        return _error("当前账户的模型用量已达上限。请检查服务额度或等额度恢复。", False)
    if re.search(r"\b401\b|unauthorized|unauthenticated|invalid_api_key|login required|not logged in|authentication failed", msg):
        return _error("Codex 当前无法验证账户。请在 Codex 中检查登录状态和服务设置。", False)
    if re.search(r"\b403\b|forbidden|access denied|permission denied", msg):
        return _error("当前账户或服务策略不允许这次请求。请检查模型访问权限。", False)
    if re.search(r"model_not_found|modelnotfound|unsupported model|model is not supported|unknown model", msg):
        return _error("当前模型不可用。请在 Codex 中选择可用模型。", False)
    if re.search(r"\b429\b|rate[_ -]?limit|too many requests", msg):
        return _error("模型服务当前请求过多，请稍后重试。")
    if re.search(r"\b50[0234]\b|upstream|overloaded|serveroverloaded|bad gateway", msg):
        return _error("模型服务暂时没有正常响应，请稍后重试。")
    if re.search(r"timed? out|timeout|connection|network|failed to connect|streamdisconnected", msg):
        return _error("连接模型服务时中断或超时。请检查网络后重试。")
    if "isolateddynamictools" in msg or "isolated dynamic tools" in msg:
        return _error("当前 Codex 不支持独立文本会话，请升级 Codex 后再试。", False)
    return _error("Codex 未能完成本次回答。请重试，或在 Codex 中检查模型服务。")


_HELLO = {
    "clientInfo": {"name": "jarvis", "title": "Jarvis", "version": "0.1.0"},
    "capabilities": {"experimentalApi": True, "explicitGatewayOauth": True},
}
_START = {
    # With isolatedDynamicTools the host only exposes the supplied dynamicTools.
    # An empty list means no tools (including MCP, web search, files or shell).
    "isolatedDynamicTools": True, "dynamicTools": [], "environments": [],
    "ephemeral": True, "sandbox": "read-only", "approvalPolicy": "never",
    "baseInstructions": (
        "你是 Jarvis，桌面个人助手。本轮是纯文字问答，只能使用用户提供的内容和已有知识。"
        "无法操作电脑、查阅文件、联网或执行后台任务；不要声称已执行任何操作。"
    ),
    "developerInstructions": (
        "用清楚自然的语言直接回答问题，默认中文。区分用户提供的资料和当前请求。"
        "需要实时信息或外部操作时，如实说明缺少的能力。"
    ),
}


def _isolated(result):
    sandbox = result.get("sandbox") or {}
    return (
        result.get("isolatedDynamicTools") is True
        and (result.get("thread") or {}).get("ephemeral") is True
        and result.get("approvalPolicy") == "never"
        and sandbox.get("type") == "readOnly"
        and not sandbox.get("networkAccess")
        and not result.get("instructionSources")
    )


def _reader(pipe, inbox):
    try:
        with pipe:
            for line in pipe:
                if line.strip():
                    packet = json.loads(line)
                    if not isinstance(packet, dict):
                        break
                    inbox.put(packet)
    except (OSError, ValueError):
        pass
    finally:
        inbox.put(None)


def _send(proc, method, params, ident=None):
    payload = {"method": method, "params": params}
    if ident is not None:
        payload["id"] = ident
    proc.stdin.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
    proc.stdin.flush()


def _finish(proc, thread_id, turn_id):
    if proc.poll() is None and thread_id and turn_id:
        try:
            _send(proc, "turn/interrupt", {"threadId": thread_id, "turnId": turn_id}, 3)
        except OSError:
            pass
    try:
        proc.stdin.close()
    except OSError:
        pass
    try:
        proc.wait(timeout=1.5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()


def stream(prompt: str, cancel: threading.Event, assistant: str = "Jarvis"):
    """Yield stage, delta, usage and safe error records. Cancellation is silent."""
    if cancel.is_set():
        return
    if not isinstance(prompt, str) or not prompt.strip():
        yield _error("请先输入要问的内容。", False)
        return
    exe = _executable()
    if not exe:
        yield _error("本机未找到 Codex 命令行程序，请安装并登录后再试。", False)
        return

    proc = thread_id = turn_id = None
    sent = set()
    yield {"stage": "正在连接 Codex"}
    if cancel.is_set():
        return
    try:
        proc = subprocess.Popen(
            [exe, "app-server", "--stdio", "--disable", "hooks",
             "--disable", "apps", "--disable", "plugins"],
            cwd=Path(__file__).resolve().parent, stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        inbox = queue.Queue()
        threading.Thread(target=_reader, args=(proc.stdout, inbox), daemon=True).start()
        name = "Selena" if assistant == "Selena" else "Jarvis"
        voice = ("用温和、好奇的口吻，留意细节，自然地回应。"
                 if name == "Selena" else "沉着、利落，先给结论，必要时给出下一步。")
        start = {**_START, "baseInstructions": _START["baseInstructions"].replace("Jarvis", name),
                 "developerInstructions": _START["developerInstructions"] + voice}
        _send(proc, "initialize", _HELLO, 0)
        deadline = time.monotonic() + 25
        while not cancel.is_set():
            if time.monotonic() > deadline:
                yield _error("等待 Codex 响应超时，本次请求已停止。请稍后重试。")
                return
            try:
                packet = inbox.get(timeout=0.1)
            except queue.Empty:
                continue
            if cancel.is_set():
                return
            if packet is None:
                yield _error("Codex 已断开连接。请确认命令行程序可用后重试。")
                return

            method = packet.get("method")
            ident = packet.get("id")
            if method and ident is not None:
                # No requests for tools, credentials or approvals are permitted.
                yield _error("这次请求超出文字问答范围，已停止。", False)
                return
            if packet.get("error"):
                yield _translate(packet["error"])
                return
            result = packet.get("result") or {}
            if ident == 0:
                _send(proc, "initialized", {})
                _send(proc, "thread/start", start, 1)
                continue
            if ident == 1:
                if not _isolated(result):
                    yield _error("Codex 未能建立独立的只读会话，问题尚未发送。请检查本机版本。", False)
                    return
                thread_id = result["thread"]["id"]
                yield {"stage": "正在提交问题"}
                if cancel.is_set():
                    return
                _send(proc, "turn/start", {
                    "threadId": thread_id, "effort": "low",
                    "input": [{"type": "text", "text": prompt}],
                }, 2)
                deadline = time.monotonic() + 180
                continue
            if ident == 2:
                turn_id = result["turn"]["id"]
                yield {"stage": "正在思考"}
                continue

            params = packet.get("params") or {}
            if not thread_id or params.get("threadId") != thread_id:
                continue
            turn = params.get("turn") or {}
            event_turn = params.get("turnId") or turn.get("id")
            if turn_id and event_turn and event_turn != turn_id:
                continue
            if method == "turn/started":
                turn_id = turn["id"]
            elif method == "error":
                if params.get("willRetry"):
                    yield {"stage": "Codex 正在重新连接"}
                else:
                    yield _translate(params.get("error"))
                    return
            elif method == "item/agentMessage/delta" and params.get("delta"):
                sent.add(params["itemId"])
                yield {"delta": params["delta"]}
            elif method == "item/completed":
                item = params.get("item") or {}
                if item.get("type") == "agentMessage" and item.get("text") and item["id"] not in sent:
                    sent.add(item["id"])
                    yield {"delta": item["text"]}
            elif method == "thread/tokenUsage/updated":
                usage = params.get("tokenUsage") or {}
                total = usage.get("total") or {}
                if "inputTokens" in total and "outputTokens" in total:
                    yield {"usage": {
                        "input": total["inputTokens"], "output": total["outputTokens"],
                        "window": usage.get("modelContextWindow"),
                    }}
            elif method == "turn/completed":
                turn_id = None
                if turn.get("status") != "completed":
                    yield _translate(turn.get("error"))
                elif not sent:
                    yield _error("Codex 没有返回文字，请换个说法或重试。")
                return
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
        if not cancel.is_set():
            yield _error("本机 Codex 连接异常，请检查版本和登录状态后重试。")
    finally:
        if proc is not None:
            _finish(proc, thread_id, turn_id)
