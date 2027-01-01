@echo off
setlocal
cd /d "%~dp0"
where python.exe >nul 2>&1
if not errorlevel 1 (
    python.exe -I -B -S "%~dp0documents.py" --enable-pdf
) else (
    py.exe -3 -I -B -S "%~dp0documents.py" --enable-pdf
)
if errorlevel 1 (
    echo PDF support was not installed. Check the network and Python installation.
) else (
    echo PDF support is enabled for this copy of JarvisHalo.
)
pause
