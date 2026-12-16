@echo off
rem Agent Builder - double-click to start (Windows)
cd /d "%~dp0"
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8

where py >nul 2>nul
if not errorlevel 1 (
  py -3 run.py
  goto done
)

where python >nul 2>nul
if not errorlevel 1 (
  python run.py
  goto done
)

echo.
echo  [Agent Builder] Python was not found.
echo  Install Python 3.10 or newer from https://www.python.org/downloads/
echo  and check "Add python.exe to PATH" during installation.
echo.

:done
echo.
pause