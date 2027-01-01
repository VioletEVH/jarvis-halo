"""Local Windows telemetry for JarvisHalo. No external packages or background worker.

snapshot() is read-only and JSON-ready; unknown measurements are None.
focus_app(pid) is a separate, explicit action. Never run it while polling.
"""

import ctypes as c
from ctypes import wintypes as w
import os
import shutil
import threading
import time


class _Memory(c.Structure):
    _fields_ = [
        ("length", w.DWORD), ("load", w.DWORD),
        ("total", c.c_uint64), ("available", c.c_uint64),
        ("total_page", c.c_uint64), ("avail_page", c.c_uint64),
        ("total_virtual", c.c_uint64), ("avail_virtual", c.c_uint64),
        ("avail_extended_virtual", c.c_uint64),
    ]


class _Power(c.Structure):
    _fields_ = [
        ("ac", c.c_ubyte), ("flags", c.c_ubyte), ("percent", c.c_ubyte),
        ("saver", c.c_ubyte), ("remaining", w.DWORD), ("lifetime", w.DWORD),
    ]


def _bind(lib, name, result, *args):
    fn = getattr(lib, name)
    fn.restype = result
    fn.argtypes = args
    return fn


_windows = os.name == "nt"
if _windows:
    kernel, user = c.WinDLL("kernel32"), c.WinDLL("user32")
    _times = _bind(kernel, "GetSystemTimes", w.BOOL, *[c.POINTER(w.FILETIME)] * 3)
    _memory = _bind(kernel, "GlobalMemoryStatusEx", w.BOOL, c.POINTER(_Memory))
    _power = _bind(kernel, "GetSystemPowerStatus", w.BOOL, c.POINTER(_Power))
    _tick = _bind(kernel, "GetTickCount64", c.c_uint64)
    _open = _bind(kernel, "OpenProcess", w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
    _close = _bind(kernel, "CloseHandle", w.BOOL, w.HANDLE)
    _query_name = _bind(kernel, "QueryFullProcessImageNameW", w.BOOL, w.HANDLE,
                        w.DWORD, w.LPWSTR, c.POINTER(w.DWORD))
    _callback = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    _enum = _bind(user, "EnumWindows", w.BOOL, _callback, w.LPARAM)
    _foreground = _bind(user, "GetForegroundWindow", w.HWND)
    _visible = _bind(user, "IsWindowVisible", w.BOOL, w.HWND)
    _minimized = _bind(user, "IsIconic", w.BOOL, w.HWND)
    _style = _bind(user, "GetWindowLongW", w.LONG, w.HWND, c.c_int)
    _owner = _bind(user, "GetWindow", w.HWND, w.HWND, w.UINT)
    _named = _bind(user, "GetWindowTextLengthW", c.c_int, w.HWND)
    _pid = _bind(user, "GetWindowThreadProcessId", w.DWORD, w.HWND, c.POINTER(w.DWORD))
    _class = _bind(user, "GetClassNameW", c.c_int, w.HWND, w.LPWSTR, c.c_int)
    _show = _bind(user, "ShowWindowAsync", w.BOOL, w.HWND, c.c_int)
    _focus = _bind(user, "SetForegroundWindow", w.BOOL, w.HWND)
    _position = _bind(user, "SetWindowPos", w.BOOL, w.HWND, w.HWND, c.c_int,
                      c.c_int, c.c_int, c.c_int, w.UINT)
    try:
        _dwm = _bind(c.WinDLL("dwmapi"), "DwmGetWindowAttribute", w.LONG,
                     w.HWND, w.DWORD, c.POINTER(w.DWORD), w.DWORD)
    except (OSError, AttributeError):
        _dwm = None


def _read_times():
    idle, kernel_time, user_time = w.FILETIME(), w.FILETIME(), w.FILETIME()
    if not _times(c.byref(idle), c.byref(kernel_time), c.byref(user_time)):
        return None

    def ticks(ft):
        return (ft.dwHighDateTime << 32) | ft.dwLowDateTime

    # Windows includes time spent idle in the kernel counter.
    return ticks(idle), ticks(kernel_time) + ticks(user_time)


_cpu_lock = threading.Lock()
_previous = _read_times() if _windows else None
_sampled = time.monotonic()
_last_cpu = None


def _cpu():
    global _previous, _sampled, _last_cpu
    with _cpu_lock:
        elapsed = time.monotonic() - _sampled
        if elapsed < 0.3 and _last_cpu is not None:
            return _last_cpu
        # A cold start, or a return after a long gap, needs a fresh baseline.
        if _previous is None or elapsed > 30:
            _previous = _read_times()
            elapsed = 0
        if elapsed < 0.12:
            time.sleep(0.12 - elapsed)
        before, _previous = _previous, _read_times()
        _sampled = time.monotonic()
        _last_cpu = None
        if before and _previous:
            idle = _previous[0] - before[0]
            total = _previous[1] - before[1]
            if total > 0 and 0 <= idle <= total:
                _last_cpu = round(100 * (total - idle) / total, 1)
        return _last_cpu


_NAMES = {
    "codex": "Codex", "chatgpt": "ChatGPT", "claude": "Claude",
    "chrome": "Chrome", "msedge": "Edge", "firefox": "Firefox",
    "explorer": "文件资源管理器", "notepad": "记事本", "systemsettings": "设置",
    "windowsterminal": "Windows 终端", "powershell": "PowerShell", "pwsh": "PowerShell",
    "code": "VS Code", "cursor": "Cursor", "devenv": "Visual Studio",
    "winword": "Word", "excel": "Excel", "powerpnt": "PowerPoint",
    "wps": "WPS", "wechat": "微信", "weixin": "微信", "wxwork": "企业微信",
    "qq": "QQ", "cloudmusic": "网易云音乐", "qqmusic": "QQ 音乐",
    "kugou": "酷狗音乐", "clash-verge": "Clash Verge",
    "lark": "飞书", "taskmgr": "任务管理器", "mspaint": "画图",
}


def _process_image(pid):
    handle = _open(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return None
    try:
        path = c.create_unicode_buffer(32768)
        size = w.DWORD(len(path))
        if _query_name(handle, 0, path, c.byref(size)):
            return path.value
    finally:
        _close(handle)
    return None


def _app_name(pid):
    path = _process_image(pid)
    if path:
        stem = os.path.splitext(os.path.basename(path))[0]
        return _NAMES.get(stem.casefold(), stem)
    return None


def _window_pid(hwnd):
    pid = w.DWORD()
    _pid(hwnd, c.byref(pid))
    return pid.value


def _is_app_window(hwnd, *, include_hidden=False):
    if (not include_hidden and not _visible(hwnd)) or _named(hwnd) <= 0:
        return False
    style = _style(hwnd, -20)  # GWL_EXSTYLE
    if style & 0x08000080:  # WS_EX_NOACTIVATE or WS_EX_TOOLWINDOW
        return False
    if not (style & 0x40000) and _owner(hwnd, 4):  # WS_EX_APPWINDOW / GW_OWNER
        return False
    if _dwm:
        cloaked = w.DWORD()
        if _dwm(hwnd, 14, c.byref(cloaked), c.sizeof(cloaked)) == 0 and cloaked.value:
            return False
    cls = c.create_unicode_buffer(256)
    _class(hwnd, cls, len(cls))
    return cls.value not in {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"}


def _apps():
    # Retain HWND only internally. Never read titles, paths of opened files or tab URLs.
    handles = []

    @_callback
    def collect(hwnd, _):
        handles.append(hwnd)
        return True

    if not _enum(collect, 0):
        return []
    foreground, names, groups = _foreground(), {}, {}
    for hwnd in handles:
        if not _is_app_window(hwnd):
            continue
        pid = _window_pid(hwnd)
        if pid not in names:
            names[pid] = _app_name(pid) if pid else None
        name = names[pid]
        if not name:
            continue
        key = name.casefold()
        active, minimized = hwnd == foreground, bool(_minimized(hwnd))
        if key not in groups:
            groups[key] = dict(pid=pid, name=name, windows=0, active=False,
                               minimized=True, hwnd=hwnd)
        row = groups[key]
        row["windows"] += 1
        if active or (row["minimized"] and not minimized and not row["active"]):
            row.update(pid=pid, hwnd=hwnd)
        row["active"] |= active
        row["minimized"] &= minimized
    return list(groups.values())


def _activate(hwnd, pid, *, restore_hidden=False):
    """Restore first, then ask Windows to activate this exact main window."""
    if _window_pid(hwnd) != pid or not _is_app_window(hwnd, include_hidden=restore_hidden):
        return False
    if _minimized(hwnd):
        _show(hwnd, 9)  # SW_RESTORE
    elif restore_hidden and not _visible(hwnd):
        _show(hwnd, 5)  # SW_SHOW preserves the prior size and position.
    ready = 0
    for _ in range(15):
        if _window_pid(hwnd) != pid:
            return False
        if _visible(hwnd) and not _minimized(hwnd):
            if _foreground() == hwnd:
                return True
            if ready in (0, 6):
                _focus(hwnd)
            elif ready == 3:
                # HWND_TOP (never TOPMOST), no resize/move; don't block a
                # server thread if the application's UI thread isn't pumping.
                _position(hwnd, 0, 0, 0, 0, 0, 0x4000 | 0x0002 | 0x0001)
            ready += 1
        time.sleep(0.025)
    return _window_pid(hwnd) == pid and _foreground() == hwnd and _visible(hwnd) and not _minimized(hwnd)


def focus_app(pid: int) -> bool:
    """Request normal Windows activation; respect foreground-lock restrictions."""
    if not _windows or type(pid) is not int or not 0 < pid <= 0xFFFFFFFF:
        return False
    try:
        target = next((app for app in _apps() if app["pid"] == pid), None)
        if not target:
            return False
        return _activate(target["hwnd"], pid)
    except OSError:
        pass
    return False


def snapshot() -> dict:
    """Percentages, GiB and uptime seconds. Each unavailable source degrades alone."""
    data = dict.fromkeys(("cpu", "memory", "memory_total_gb", "memory_used_gb",
                          "disk", "disk_total_gb", "disk_free_gb", "battery",
                          "plugged", "uptime"))
    data["apps"] = []
    if not _windows:
        return data

    data.update(uptime=_tick() // 1000, cpu=_cpu())
    mem = _Memory()
    mem.length = c.sizeof(mem)
    if _memory(c.byref(mem)) and mem.total:
        used = mem.total - mem.available
        data.update(memory=round(used * 100 / mem.total, 1),
                    memory_total_gb=round(mem.total / 2**30, 1),
                    memory_used_gb=round(used / 2**30, 1))
    power = _Power()
    if _power(c.byref(power)):
        if power.ac in (0, 1):
            data["plugged"] = bool(power.ac)
        if power.percent <= 100 and not power.flags & 128:
            data["battery"] = power.percent
    try:
        total, used, free = shutil.disk_usage(os.environ.get("SystemDrive", "C:") + "/")
        if total:
            data.update(disk=round(used * 100 / total, 1),
                        disk_total_gb=round(total / 2**30, 1),
                        disk_free_gb=round(free / 2**30, 1))
    except OSError:
        pass
    try:
        for row in _apps():
            del row["hwnd"]
            data["apps"].append(row)
    except OSError:
        pass
    return data
