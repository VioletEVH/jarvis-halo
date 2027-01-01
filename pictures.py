"""Inline images are separate from the prompt, filenames and conversation log."""

import base64
import binascii
import json

_LIMIT = 8 * 1024 * 1024
_HEADERS = {
    "image/png": b"\x89PNG\r\n\x1a\n",
    "image/jpeg": b"\xff\xd8\xff",
    "image/webp": b"RIFF",
}


def validate_images(images, entry, model):
    if not isinstance(images, list) or not 1 <= len(images) <= 6:
        raise ValueError("一轮最多可添加 6 张图片。")
    if entry["id"] not in ("codex", "claude") or (model or entry.get("default")) in entry.get("textOnly", []):
        raise ValueError("当前模型仅支持文字。请切换到支持图片的 Codex 或 Claude Code 模型。")
    total = 0
    for url in images:
        if not isinstance(url, str):
            raise ValueError("图片格式无效。")
        header, _, payload = url.partition(",")
        mime = header.removeprefix("data:").removesuffix(";base64")
        if mime not in _HEADERS or header != f"data:{mime};base64":
            raise ValueError("请使用 PNG、JPEG 或 WebP 图片。")
        try:
            raw = base64.b64decode(payload, validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("图片数据不完整。") from None
        total += len(raw)
        if len(raw) < 20 or not raw.startswith(_HEADERS[mime]) or (
                mime == "image/webp" and raw[8:12] != b"WEBP"):
            raise ValueError("图片内容与格式不符。")
        if len(raw) > 4 * 1024 * 1024 or total > _LIMIT:
            raise ValueError("图片过大，请减少张数或缩小尺寸。")
    return images


def codex_input(prompt, images):
    return [{"type": "text", "text": prompt}, *({"type": "image", "url": url} for url in images)]


def claude_input(prompt, images):
    blocks = []
    for url in images:
        header, payload = url.split(",", 1)
        blocks.append({"type": "image", "source": {
            "type": "base64", "media_type": header[5:-7], "data": payload}})
    blocks.append({"type": "text", "text": prompt})
    return json.dumps({"type": "user", "message": {"role": "user", "content": blocks}},
                      ensure_ascii=False) + "\n"
