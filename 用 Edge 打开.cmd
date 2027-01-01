@echo off
setlocal
set "JARVIS_BROWSER=edge"
cd /d "%~dp0"
where pythonw.exe >nul 2>&1
if not errorlevel 1 (
    start "" pythonw.exe -B "%~dp0server.py"
    exit /b
)
where pyw.exe >nul 2>&1
if not errorlevel 1 (
    start "" pyw.exe -3 -B "%~dp0server.py"
    exit /b
)
echo JarvisHalo requires Python 3.11+ with pythonw.exe or pyw.exe available.
pause
