@echo off
setlocal
title JarvisHalo
cd /d "%~dp0"
where python.exe >nul 2>&1
if not errorlevel 1 (
    python.exe -E -B "%~dp0tools\voice.py"
) else (
    py.exe -3 -E -B "%~dp0tools\voice.py"
)
if errorlevel 1 (
    echo JarvisHalo requires Windows x64 and 64-bit Python 3.11 or newer.
    pause
)
