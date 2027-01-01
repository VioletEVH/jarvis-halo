"""Optional OpenAI-compatible MP3 synthesis. Never send a request on discovery."""
import hashlib
from http.client import HTTPConnection, HTTPSConnection, HTTPException
import json
import math
import os
import re
import threading
from urllib.parse import urlsplit


_slots = threading.BoundedSemaphore(2)
_max_audio = 10 * 1024 * 1024
_allowed_name = re.compile(r"[\w][\w./:+-]{0,127}")


class _ServiceError(ValueError):
    """Messages suitable for returning to the local interface."""


def _settings():
    if os.environ.get("JARVIS_ZIPVOICE_DIR"):
        import offline_voice
        return None, offline_voice.catalog()
    raw = os.environ.get("JARVIS_TTS_URL", "").strip()
    if not raw:
        return None
    model = os.environ.get("JARVIS_TTS_MODEL", "").strip()
    names = os.environ.get("JARVIS_TTS_VOICES", "")
    voices = list(dict.fromkeys(x.strip() for x in names.split(",") if x.strip()))
    try:
        url = urlsplit(raw)
        port = url.port
    except ValueError:
        raise ValueError("语音服务地址格式不正确。") from None
    local = url.hostname in ("localhost", "127.0.0.1", "::1")
    if (not url.hostname or not url.path.startswith("/") or not raw.isascii()
            or re.search(r"[\x00-\x20\\?#@]", raw)
            or url.scheme not in (("http", "https") if local else ("https",))
            or port == 0):
        raise ValueError("请配置完整的 HTTPS 语音地址，或使用本机回环地址。")
    if (not _allowed_name.fullmatch(model) or not 1 <= len(voices) <= 64
            or not all(_allowed_name.fullmatch(v) for v in voices)):
        raise ValueError("请检查语音模型及音色列表。")
    endpoint = hashlib.sha256((raw + "\n" + model).encode()).hexdigest()[:24]
    public = dict(available=True, origin=f"{url.scheme}://{url.netloc}", model=model,
                  voices=voices, local=local, endpoint=endpoint)
    return url, public


def catalog():
    try:
        config = _settings()
        return config[1] if config else {"available": False}
    except ValueError as exc:
        return {"available": False, "error": str(exc)}


def render(data):
    """Synthesize one bounded phrase. Only the server can configure a destination."""
    config = _settings()
    if not config or not isinstance(data, dict) or data.get("allow") is not True:
        raise ValueError("请先选择语音服务并允许朗读。")
    url, public = config
    if data.get("endpoint") != public["endpoint"] or data.get("voice") not in public["voices"]:
        raise ValueError("语音服务或音色已变更，请重新选择。")
    text, rate = data.get("text"), data.get("rate", 1)
    if not isinstance(text, str) or not text.strip() or len(text) > 1200:
        raise ValueError("这段朗读文字为空或过长。")
    if type(rate) not in (int, float) or not .6 <= rate <= 1.7 or not math.isfinite(rate):
        raise ValueError("请将语速设在 0.6 到 1.7 之间。")
    if public.get("offline"):
        import offline_voice
        return offline_voice.render(data["voice"], text, rate, data.get("lang", "zh"))
    payload = json.dumps({"model": public["model"], "voice": data["voice"], "input": text,
                          "response_format": "mp3", "speed": rate}).encode()
    headers = {"Content-Type": "application/json", "Accept": "audio/mpeg"}
    key = os.environ.get("JARVIS_TTS_KEY", "").strip()
    if key:
        headers["Authorization"] = "Bearer " + key
    if not _slots.acquire(blocking=False):
        raise ValueError("语音服务忙，请稍后再试。")
    connection = None
    try:
        transport = HTTPSConnection if url.scheme == "https" else HTTPConnection
        connection = transport(url.hostname, url.port, timeout=25)
        connection.request("POST", url.path, body=payload, headers=headers)
        # Direct HTTP(S) only: do not follow redirects or log provider responses.
        with connection.getresponse() as response:
            if response.status in (401, 403):
                raise _ServiceError("无法验证语音服务，请检查服务授权。")
            if response.status in (402, 429):
                raise _ServiceError("语音服务暂时受限，请检查额度或稍后再试。")
            if response.status != 200:
                raise _ServiceError("合成失败，请检查语音地址、模型和音色。")
            audio = response.read(_max_audio + 1)
            if len(audio) > _max_audio or not (
                audio.startswith(b"ID3") or (len(audio) >= 4 and audio[0] == 255 and audio[1] & 0xe0 == 0xe0)
            ):
                raise _ServiceError("语音服务未返回可用的 MP3 音频。")
            return audio
    except _ServiceError:
        raise
    except (HTTPException, OSError, UnicodeError):
        raise ValueError("语音服务连接失败，可切换到本机音色。") from None
    except ValueError:
        raise ValueError("请检查语音服务配置。") from None
    finally:
        if connection:
            connection.close()
        _slots.release()
