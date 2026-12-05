@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 (
  start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:4173"
  node server.js
) else if exist "C:\Program Files\nodejs\node.exe" (
  start "" cmd /c "timeout /t 2 >nul & start http://127.0.0.1:4173"
  "C:\Program Files\nodejs\node.exe" server.js
) else (
  echo Node.js was not found. Please install Node.js 18.17 or later.
  pause
)
