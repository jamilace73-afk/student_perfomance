@echo off
setlocal

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required to run the authenticated app locally.
  echo Install Python or open the deployed HTTPS website instead.
  pause
  exit /b 1
)

start "Student Performance Analyzer local server" cmd /k "python -m http.server 8000 --bind 127.0.0.1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8000/"
exit /b 0
