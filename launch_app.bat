@echo off
setlocal

cd /d "%~dp0"

start "" "%~dp0index.html"

echo Opening Student Academic Performance Analyzer.
echo If the browser remains blank, open index.html manually from this folder.
timeout /t 3 /nobreak >nul
exit /b 0
