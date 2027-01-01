"""Read user-selected Office and PDF text in memory, without Office or cloud tools."""
import base64
import binascii
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree as ET
import zipfile


MAX_FILE = 8 * 1024 * 1024
MAX_TEXT = 30_000
_LARGE = "附件超过 8 MiB，请缩小文件后再添加。"
_LONG = "正文超过 30000 字，请只保留需要讨论的部分。"
_INVALID = "文件格式不符、已加密或内容损坏。请另存为未加密的文档后重试。"
_COMPLEX = "文档过于复杂，请拆成较小的文件后再添加。"
_NO_PDF = "JarvisHalo 尚未启用 PDF。请双击安装目录中的「启用 PDF.cmd」，完成后重新添加文件。"

# Official PyPI wheel, BSD-3-Clause; retain the license in the intact archive.
# https://pypi.org/project/pypdf/7.4.2/#files
_WHEEL = Path(__file__).resolve().parent / ".local" / "pypdf-7.4.2-py3-none-any.whl"
_URL = ("https://files.pythonhosted.org/packages/22/9e/"
        "d1dfa9f3fe72390050fff365c34137aab93f9d46771046fdd33ba0281ada/" + _WHEEL.name)
_SHA256 = "50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7"


class _DocumentError(ValueError):
    """Only messages set by this module are safe to return to the UI."""


def _valid_wheel():
    return (_WHEEL.is_file() and _WHEEL.stat().st_size < 1_000_000
            and hashlib.sha256(_WHEEL.read_bytes()).hexdigest() == _SHA256)


def _enable_pdf():
    # Only the one-click installer reaches the network. No document is accepted here.
    import tempfile
    import urllib.request
    if _valid_wheel():
        return
    with urllib.request.urlopen(_URL, timeout=30) as download:
        wheel = download.read(1_000_000)
    if hashlib.sha256(wheel).hexdigest() != _SHA256:
        raise RuntimeError("Unexpected PDF package checksum.")
    _WHEEL.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=_WHEEL.parent, delete=False) as tmp:
        tmp.write(wheel)
    os.replace(tmp.name, _WHEEL)


class _Text:
    def __init__(self):
        self.lines = []
        self.size = 0

    def add(self, value):
        value = value.replace("\0", "").strip()
        if value:
            self.size += len(value) + bool(self.lines)
            if self.size > MAX_TEXT:
                raise _DocumentError(_LONG)
            self.lines.append(value)

    def result(self):
        return "\n".join(self.lines)


def _xml(archive, name):
    part = archive.getinfo(name)
    if part.file_size > 12 * 1024 * 1024:
        raise _DocumentError(_COMPLEX)
    raw = archive.read(part)
    if b"<!DOCTYPE" in raw.replace(b"\0", b"").upper():
        raise ValueError(_INVALID)
    return ET.fromstring(raw)


def _docx(archive):
    doc = _xml(archive, "word/document.xml")
    body = doc.find("{*}body")
    if body is None:
        raise ValueError(_INVALID)
    text = _Text()
    for paragraph in body.iter():
        if not paragraph.tag.endswith("}p"):
            continue
        parts = []
        for element in paragraph.iter():
            token = element.tag.rsplit("}", 1)[-1]
            if token == "t":
                parts.append(element.text or "")
            elif token == "tab":
                parts.append("\t")
            elif token in ("br", "cr"):
                parts.append("\n")
        text.add("".join(parts))
    return text.result()


def _string(item):
    if item is None:
        return ""
    return "".join(node.text or "" for node in
                   item.findall("{*}t") + item.findall("{*}r/{*}t"))


def _cell(cell, strings):
    kind = cell.get("t")
    raw = cell.findtext("{*}v") or ""
    if kind == "inlineStr":
        return _string(cell.find("{*}is"))
    if kind == "s":
        if not raw.isdigit() or len(raw) > 8 or int(raw) >= len(strings):
            raise ValueError(_INVALID)
        return strings[int(raw)]
    if kind == "b":
        return "TRUE" if raw == "1" else "FALSE"
    if not raw and (formula := cell.findtext("{*}f")):
        return "=" + formula  # Literal formula only. Never recalculate or follow links.
    return raw


def _xlsx(archive):
    book = _xml(archive, "xl/workbook.xml")
    rel = _xml(archive, "xl/_rels/workbook.xml.rels")
    sheets = {r.get("Id"): r.get("Target", "") for r in rel
              if r.get("TargetMode") != "External" and r.get("Type", "").endswith("/worksheet")}
    strings = []
    if "xl/sharedStrings.xml" in archive.namelist():
        strings = [_string(node) for node in _xml(archive, "xl/sharedStrings.xml").findall("{*}si")]
    text = _Text()
    seen = set()
    for sheet in book.findall("{*}sheets/{*}sheet"):
        if sheet.get("state", "visible") != "visible":
            continue
        key = next((v for k, v in sheet.attrib.items() if k.endswith("}id")), None)
        if key not in sheets:
            continue
        target = sheets[key].removeprefix("/xl/")
        if not re.fullmatch(r"worksheets/[\w.-]+\.xml", target) or target in seen:
            raise ValueError(_INVALID)
        seen.add(target)
        contents = _xml(archive, "xl/" + target)
        first = True
        for row in contents.iterfind("{*}sheetData/{*}row"):
            if row.get("hidden") in ("1", "true"):
                continue
            values = []
            for cell in row.iterfind("{*}c"):
                value = _cell(cell, strings)
                if value:
                    ref = re.fullmatch(r"([A-Z]{1,3})[0-9]{1,7}", cell.get("r", ""))
                    values.append((ref[1] + ": " if ref else "") + value)
            if values:
                if first:
                    text.add("【" + sheet.get("name", "工作表") + "】")
                    first = False
                text.add("\t".join(values))
    return text.result()


def _office(kind, raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        parts = archive.infolist()
        if len(parts) > 1500 or sum(f.file_size for f in parts) > 48 * 1024 * 1024:
            raise _DocumentError(_COMPLEX)
        if len(set(archive.namelist())) != len(parts) or any(
                f.flag_bits & 1 or f.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                or f.filename.startswith("/") or "\\" in f.filename or ".." in f.filename.split("/")
                for f in parts):
            raise ValueError(_INVALID)
        return _docx(archive) if kind == ".docx" else _xlsx(archive)


def _pdf(raw):
    if not raw.startswith(b"%PDF-"):
        raise ValueError(_INVALID)
    if not _valid_wheel():
        raise _DocumentError(_NO_PDF)
    sys.path.insert(0, str(_WHEEL))
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(raw))
    if reader.is_encrypted:
        raise _DocumentError("PDF 已加密。请另存为未加密的 PDF 后再添加。")
    text = _Text()
    for page in reader.pages:
        text.add(page.extract_text() or "")
    return text.result()


def _limit_memory():
    """Bound allocations for compressed documents in this disposable process."""
    limit = 384 * 1024 * 1024
    if os.name != "nt":
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        return
    import ctypes as c
    from ctypes import wintypes as w

    class Limits(c.Structure):
        _fields_ = [("times", c.c_longlong * 2), ("flags", w.DWORD),
                    ("working_set", c.c_size_t * 2), ("processes", w.DWORD),
                    ("affinity", c.c_size_t), ("priority", w.DWORD), ("scheduling", w.DWORD),
                    ("io", c.c_ulonglong * 6), ("process_memory", c.c_size_t),
                    ("other_limits", c.c_size_t * 3)]

    kernel = c.WinDLL("kernel32")
    kernel.CreateJobObjectW.restype = w.HANDLE
    kernel.SetInformationJobObject.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    job = kernel.CreateJobObjectW(None, None)
    config = Limits(flags=0x100, process_memory=limit)  # JOB_OBJECT_LIMIT_PROCESS_MEMORY
    if not (job and kernel.SetInformationJobObject(job, 9, c.byref(config), c.sizeof(config))
            and kernel.AssignProcessToJobObject(job, w.HANDLE(-1))):
        raise OSError()
    # Keep this job handle until the worker exits.


def _worker(kind):
    try:
        _limit_memory()
        raw = sys.stdin.buffer.read(MAX_FILE + 1)
        if len(raw) > MAX_FILE:
            raise _DocumentError(_LARGE)
        value = _pdf(raw) if kind == ".pdf" else _office(kind, raw)
        if not value:
            if kind == ".pdf":
                raise _DocumentError("PDF 中没有可提取的文字，可能是扫描件。请粘贴相关页面截图。")
            raise _DocumentError("没有找到可读取的正文，请检查文档或粘贴需要讨论的文字。")
        return {"text": value}
    except (MemoryError, RecursionError):
        return {"error": _COMPLEX}
    except _DocumentError as exc:
        return {"error": str(exc)}
    except Exception:
        # Never expose document contents, filesystem paths or parser diagnostics.
        return {"error": _INVALID}


def extract(data):
    """Accept a bare file name and strict base64. Never read a caller's path."""
    if not isinstance(data, dict):
        raise ValueError("附件格式无效。")
    name, payload = data.get("name"), data.get("data")
    if (not isinstance(name, str) or not 1 <= len(name) <= 255
            or re.search(r'[\\/:*?"<>|\x00-\x1f]', name)):
        raise ValueError("请直接添加文件，不要输入文件路径。")
    kind = Path(name).suffix.lower()
    if kind not in (".docx", ".xlsx", ".pdf"):
        raise ValueError("请选择 DOCX、XLSX 或 PDF 文件。")
    if not isinstance(payload, str) or not payload:
        raise ValueError("附件为空或读取失败，请重新添加。")
    if len(payload) > (MAX_FILE + 2) // 3 * 4:
        raise ValueError(_LARGE)
    try:
        raw = base64.b64decode(payload, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("附件内容不完整，请重新添加。") from None
    if len(raw) > MAX_FILE:
        raise ValueError(_LARGE)
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-B", "-S", str(Path(__file__).resolve()), "--extract", kind],
            input=raw, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=15, check=True,
        )
        response = json.loads(proc.stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        raise ValueError(_COMPLEX) from None
    if response.get("error"):
        raise ValueError(response["error"])
    return response


if __name__ == "__main__":
    if sys.argv[1:] == ["--enable-pdf"]:
        _enable_pdf()
    elif len(sys.argv) == 3 and sys.argv[1] == "--extract":
        result = _worker(sys.argv[2])
        sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))
    else:
        raise SystemExit("Run with --enable-pdf to install PDF support.")
