"""Small PNG icons for running Windows apps. Only image() is public."""

import ctypes as c
from ctypes import wintypes as w
from functools import lru_cache
import os
import struct
import zlib

_SIZE = 32


def _bind(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.restype, fn.argtypes = result, args
    return fn


if os.name == "nt":
    _kernel, _user, _gdi = map(c.WinDLL, ("kernel32", "user32", "gdi32"))
    _open = _bind(_kernel, "OpenProcess", w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
    _close = _bind(_kernel, "CloseHandle", w.BOOL, w.HANDLE)
    _query = _bind(_kernel, "QueryFullProcessImageNameW", w.BOOL, w.HANDLE,
                   w.DWORD, w.LPWSTR, c.POINTER(w.DWORD))
    _drive = _bind(_kernel, "GetDriveTypeW", w.UINT, w.LPCWSTR)
    _extract = _bind(_user, "PrivateExtractIconsW", w.UINT, w.LPCWSTR, c.c_int,
                     c.c_int, c.c_int, c.POINTER(w.HICON), c.POINTER(w.UINT), w.UINT, w.UINT)
    _destroy = _bind(_user, "DestroyIcon", w.BOOL, w.HICON)
    _draw = _bind(_user, "DrawIconEx", w.BOOL, w.HDC, c.c_int, c.c_int, w.HICON,
                  c.c_int, c.c_int, w.UINT, w.HBRUSH, w.UINT)
    _dc = _bind(_gdi, "CreateCompatibleDC", w.HDC, w.HDC)
    _delete_dc = _bind(_gdi, "DeleteDC", w.BOOL, w.HDC)
    _dib = _bind(_gdi, "CreateDIBSection", w.HBITMAP, w.HDC, c.c_void_p,
                 w.UINT, c.POINTER(c.c_void_p), w.HANDLE, w.DWORD)
    _select = _bind(_gdi, "SelectObject", w.HGDIOBJ, w.HDC, w.HGDIOBJ)
    _delete = _bind(_gdi, "DeleteObject", w.BOOL, w.HGDIOBJ)
    _flush = _bind(_gdi, "GdiFlush", w.BOOL)


def _png(black, white):
    # Recover straight alpha from two renders, including legacy mask-based icons.
    rows = bytearray()
    visible = False
    for i in range(0, len(black), 4):
        if i % (_SIZE * 4) == 0:
            rows.append(0)  # PNG filter: none
        alpha = min(255, 255 + black[i] - white[i])
        if alpha:
            visible = True
            for j in (i + 2, i + 1, i):  # DIB is BGRA
                rows.append(min(255, (black[j] * 255 + alpha // 2) // alpha))
            rows.append(alpha)
        else:
            rows.extend(b"\0" * 4)
    if not visible:
        return None

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    header = struct.pack(">IIBBBBB", _SIZE, _SIZE, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


@lru_cache(maxsize=96)
def _icon(path):
    # Read only the executable's icon resource. No application launch or shell extensions.
    icon = w.HICON()
    dc = bitmap = old = None
    try:
        if _extract(path, 0, _SIZE, _SIZE, c.byref(icon), None, 1, 0) != 1 or not icon:
            return None
        dc = _dc(None)
        if not dc:
            return None
        # BITMAPINFOHEADER: a negative height requests top-down 32-bit BI_RGB.
        header = struct.pack("<IiiHH6I", 40, _SIZE, -_SIZE, 1, 32, 0, 0, 0, 0, 0, 0)
        bits = c.c_void_p()
        bitmap = _dib(dc, header, 0, c.byref(bits), None, 0)
        if not bitmap or not bits:
            return None
        old = _select(dc, bitmap)
        if not old:
            return None
        images = []
        for background in (0, 255):
            length = _SIZE * _SIZE * 4
            c.memset(bits, background, length)
            if not _draw(dc, 0, 0, icon, _SIZE, _SIZE, 0, None, 3) or not _flush():
                return None
            images.append(c.string_at(bits, length))
        return _png(*images)
    finally:
        if old:
            _select(dc, old)
        if bitmap:
            _delete(bitmap)
        if dc:
            _delete_dc(dc)
        if icon:
            _destroy(icon)


def image(pid: int) -> bytes | None:
    """Read an application's icon, returning None for missing or inaccessible apps."""
    if os.name != "nt" or type(pid) is not int or not 0 < pid <= 0xFFFFFFFF:
        return None
    try:
        process = _open(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not process:
            return None
        try:
            path = c.create_unicode_buffer(32768)
            size = w.DWORD(len(path))
            if not _query(process, 0, path, c.byref(size)):
                return None
            name = path.value
        finally:
            _close(process)
        # Recheck the PID on every request; Windows may reuse it after an app quits.
        if name[1:3] != ":\\" or _drive(name[:3]) == 4:  # Skip UNC and mapped network drives.
            return None
        return _icon(name)
    except (OSError, ValueError):
        return None
