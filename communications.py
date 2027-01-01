"""Local channel availability. Polling never activates a window or visits a URL."""

import ctypes as c
from ctypes import wintypes as w
import os
from pathlib import Path
import re
import subprocess
import threading
import time

import desktop


_CLIENTS = {
    "wechat": ("微信", ("Weixin.exe", "WeChat.exe")),
    "qq": ("QQ", ("QQ.exe", "QQNT.exe")),
}
_WEB = {"messages": "https://x.com/i/chat", "feed": "https://x.com/home"}
_EXES = {exe.casefold(): key for key, (_, files) in _CLIENTS.items() for exe in files}
_EXES["twitter.exe"] = "x"
_LOCK = threading.Lock()
_cached = {}
_launchers = {}
_next_scan = _next_install = 0


if os.name == "nt":
    import winreg

    class _Process(c.Structure):
        _fields_ = [
            ("size", w.DWORD), ("usage", w.DWORD), ("pid", w.DWORD),
            ("heap", c.c_size_t), ("module", w.DWORD), ("threads", w.DWORD),
            ("parent", w.DWORD), ("priority", w.LONG), ("flags", w.DWORD),
            ("name", w.WCHAR * 260),
        ]

    _kernel = c.WinDLL("kernel32", use_last_error=True)
    _snapshot = desktop._bind(_kernel, "CreateToolhelp32Snapshot", w.HANDLE, w.DWORD, w.DWORD)
    _first = desktop._bind(_kernel, "Process32FirstW", w.BOOL, w.HANDLE, c.POINTER(_Process))
    _next = desktop._bind(_kernel, "Process32NextW", w.BOOL, w.HANDLE, c.POINTER(_Process))
    _session = desktop._bind(_kernel, "ProcessIdToSessionId", w.BOOL, w.DWORD, c.POINTER(w.DWORD))
    _drive = desktop._bind(_kernel, "GetDriveTypeW", w.UINT, w.LPCWSTR)
    _find = desktop._bind(desktop.user, "FindWindowW", w.HWND, w.LPCWSTR, w.LPCWSTR)


def _running():
    """Only executable basenames in this desktop session; no command lines."""
    current, session = w.DWORD(), w.DWORD()
    if not _session(os.getpid(), c.byref(current)):
        return None
    handle = _snapshot(2, 0)  # TH32CS_SNAPPROCESS
    if handle == w.HANDLE(-1).value:
        return None
    try:
        found = {key: set() for key in (*_CLIENTS, "x")}
        item = _Process()
        item.size = c.sizeof(item)
        more = _first(handle, c.byref(item))
        while more:
            key = _EXES.get(item.name.casefold())
            if key and _session(item.pid, c.byref(session)) and session.value == current.value:
                found[key].add(item.pid)
            more = _next(handle, c.byref(item))
        return found if c.get_last_error() == 18 else None  # ERROR_NO_MORE_FILES
    finally:
        desktop._close(handle)


def _locations(channel):
    """Yield installation locations, never shell commands or uninstall strings."""
    names = [Path(name).stem for name in _CLIENTS[channel][1]]
    keys = []
    for name in names:
        keys.extend([
            (rf"Tencent\{name}", ("InstallPath", "Install")),
            (rf"Microsoft\Windows\CurrentVersion\App Paths\{name}.exe", ("",)),
            (rf"Microsoft\Windows\CurrentVersion\Uninstall\{name}", ("InstallLocation", "DisplayIcon")),
        ])
    for root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        for view in (winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY):
            for key, props in keys:
                try:
                    with winreg.OpenKey(root, "SOFTWARE\\" + key, 0, winreg.KEY_READ | view) as k:
                        for prop in props:
                            try:
                                value, kind = winreg.QueryValueEx(k, prop)
                            except OSError:
                                continue
                            if kind in (winreg.REG_SZ, winreg.REG_EXPAND_SZ):
                                if prop == "DisplayIcon":
                                    value = re.sub(r",\s*-?\d+\s*$", "", value)
                                yield Path(os.path.expandvars(value.strip().strip('"')))
                except OSError:
                    continue
    for key in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        if root := os.getenv(key):
            for name in names:
                yield Path(root, "Tencent", name)


def _launcher(channel, pids=()):
    # Prefer the executable of the already running copy. Its location may
    # differ from a stale registry entry after an in-place client update.
    def candidates():
        for pid in sorted(pids):
            image = desktop._process_image(pid)
            if image and _EXES.get(Path(image).name.casefold()) == channel:
                yield Path(image)
        yield from _locations(channel)
    for folder in candidates():
        if not re.fullmatch(r"[a-zA-Z]:", folder.drive) or not folder.is_absolute():
            continue
        if _drive(folder.anchor) != 3 or any(x in str(folder)[2:] for x in ('"', ":", "\0")):
            continue
        paths = [folder] if folder.suffix.lower() == ".exe" else [
            folder / sub / exe for sub in ("", "Bin") for exe in _CLIENTS[channel][1]]
        for path in paths:
            if _EXES.get(path.name.casefold()) != channel:
                continue
            try:
                if path.is_file():
                    real = path.resolve(strict=True)
                    if _EXES.get(real.name.casefold()) == channel and _drive(real.anchor) == 3:
                        return str(real)
            except (OSError, ValueError):
                continue
    return None


def _restore_tray(channel, pids):
    """Only restore a single recognized messenger main window, never a popup."""
    matches = []
    titles = ("微信", "WeChat", "Weixin") if channel == "wechat" else ("QQ", "QQNT")
    classes = (r"Qt\d+QWindowIcon|WeChatMainWndForPC|WeixinMainWndForPC"
               if channel == "wechat" else r"Chrome_WidgetWin_1|TXGuiFoundation|QQMainWindow")

    @desktop._callback
    def collect(hwnd, _):
        pid = desktop._window_pid(hwnd)
        if pid not in pids or desktop._visible(hwnd):
            return True
        name = c.create_unicode_buffer(128)
        desktop._class(hwnd, name, len(name))
        if (re.fullmatch(classes, name.value) and desktop._is_app_window(hwnd, include_hidden=True)
                and any(_find(name.value, title) == hwnd for title in titles)):
            matches.append((hwnd, pid))
        return True

    if not desktop._enum(collect, 0) or len(matches) != 1:
        return False
    hwnd, pid = matches[0]
    return desktop._activate(hwnd, pid, restore_hidden=True)


def _after_launch(channel, label):
    """Distinguish foreground activation from a process or shell launch."""
    deadline = time.monotonic() + 3.5
    seen = False
    requested = set()
    while time.monotonic() < deadline:
        time.sleep(0.18)
        processes = _running()
        if not processes or not processes[channel]:
            continue
        pids = processes[channel]
        seen = True
        apps = [app for app in desktop._apps() if app["pid"] in pids]
        for app in apps:
            if app.get("active") and not app.get("minimized"):
                return dict(ok=True, message=f"已打开{label}，请在应用内选择会话。")
            if app["pid"] not in requested:
                requested.add(app["pid"])
                if desktop.focus_app(app["pid"]):
                    return dict(ok=True, message=f"已打开{label}，请在应用内选择会话。")
    if requested:
        return dict(ok=False, message=f"{label}窗口已打开，Windows 未允许切到前台，请点任务栏图标。")
    if seen:
        return dict(ok=False, message=f"{label}正在后台运行，尚未显示窗口。请稍候或从系统托盘打开。")
    return dict(ok=False, message=f"已请求启动{label}，尚未检测到进程。请稍候或检查安装位置。")


def _x_package():
    # An installed Store app tells us nothing about browser tabs or account state.
    if not hasattr(_kernel, "GetPackagesByPackageFamily"):
        return False
    count, length = w.DWORD(), w.DWORD()
    rc = _kernel.GetPackagesByPackageFamily("9E2F88E3.Twitter_wgeqdkkx372wm",
                                           c.byref(count), None, c.byref(length), None)
    return rc in (0, 122) and count.value > 0


def _unread(channel, pids):
    """Ask Windows for exact aggregate labels, never fetch a window's text.

    Plain app names, bare numbers, tray icons and notifications aren't counts.
    A client without an explicit aggregate label leaves this field unknown.
    """
    if not pids:
        return None
    windows = []

    @desktop._callback
    def collect(hwnd, _):
        if desktop._window_pid(hwnd) in pids and desktop._is_app_window(hwnd):
            windows.append(hwnd)
        return True

    if not desktop._enum(collect, 0) or len(windows) != 1:
        return None
    hwnd = windows[0]
    length = desktop._named(hwnd)
    name = _CLIENTS[channel][0]
    # Only try templates compatible with the known length; plain titles cost no lookups.
    for fmt in ("{} ({} 条未读消息)", "{} ({} 条未读)", "{}({}条未读消息)", "{}({}条未读)"):
        digits = length - len(fmt.format(name, ""))
        if digits in (1, 2):
            for n in (range(10) if digits == 1 else range(10, 100)):
                if _find(None, fmt.format(name, n)) == hwnd:
                    return n
    return None


def snapshot():
    global _cached, _next_scan, _launchers, _next_install
    with _LOCK:
        now = time.monotonic()
        if _cached and now < _next_scan:
            return _cached
        processes = None
        if os.name == "nt":
            if now >= _next_install:
                _launchers = {key: _launcher(key) for key in _CLIENTS}
                _launchers["x"] = _x_package()
                _next_install = now + 120
            processes = _running()
        channels = {}
        for key in (*_CLIENTS, "x"):
            pids = processes.get(key) if processes is not None else None
            # X in a browser or a PWA is indistinguishable without reading tabs.
            running = bool(pids) if pids is not None and (key != "x" or pids) else None
            channels[key] = {
                "running": running,
                "installed": True if running or _launchers.get(key) else None,
                "unread": _unread(key, pids) if key in _CLIENTS else None,
            }
        _cached, _next_scan = channels, now + 4
        return channels


def _select_unread(app):
    """Only inspect the foreground window just activated by this explicit click."""
    hwnd = app.get("hwnd")
    if not hwnd or app.get("windows") != 1:
        return False
    if desktop._foreground() != hwnd or desktop._window_pid(hwnd) != app["pid"]:
        return False
    system = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
    shell = system / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    script = Path(__file__).with_name("select_unread.ps1")
    try:
        result = subprocess.run(
            [str(shell), "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
             "-File", str(script), "-WindowHandle", str(hwnd), "-AppPid", str(app["pid"])],
            creationflags=subprocess.CREATE_NO_WINDOW, timeout=3,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def open_channel(channel, target):
    """Only explicit UI actions may call this function. No arbitrary URLs, args or paths."""
    global _next_scan, _next_install
    if not isinstance(channel, str) or not isinstance(target, str):
        return dict(ok=False, message="无法识别这个通讯入口。")
    if os.name != "nt":
        return dict(ok=False, message="请在 Windows 桌面上打开。")
    if channel == "x" and target in _WEB:
        try:
            os.startfile(_WEB[target])
            return dict(ok=True, message="已请求浏览器打开 X " + ("私信。" if target == "messages" else "动态。"))
        except OSError:
            return dict(ok=False, message="无法打开 X，请检查默认浏览器。")
    if channel not in _CLIENTS or target != "chat":
        return dict(ok=False, message="无法识别这个通讯入口。")
    label = _CLIENTS[channel][0]
    try:
        processes = _running()
        pids = processes[channel] if processes else set()
        if pids:
            apps = [app for app in desktop._apps() if app["pid"] in pids]
            for app in apps:
                if desktop.focus_app(app["pid"]):
                    if _select_unread(app):
                        return dict(ok=True, message=f"已选中{label}的未读会话。")
                    return dict(ok=True, message=f"已切换到{label}，请在应用内选择会话。")
            if not apps and _restore_tray(channel, pids):
                return dict(ok=True, message=f"已从后台唤起{label}，请在应用内选择会话。")
        # A failed foreground request isn't a terminal error. Let the
        # client's own launcher handle single-instance activation as well.
        path = _launcher(channel, pids)
        if not path:
            hint = "请从系统托盘打开。" if pids else "请检查安装位置。"
            return dict(ok=False, message=f"未找到{label}启动程序，{hint}")
        os.startfile(path, cwd=str(Path(path).parent))
        return _after_launch(channel, label)
    except OSError:
        return dict(ok=False, message=f"无法打开{label}，请从开始菜单启动。")
    finally:
        with _LOCK:
            _next_scan = _next_install = 0
