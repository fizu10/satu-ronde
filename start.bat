@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Unduh di https://nodejs.org
  pause
  exit /b 1
)
start "" /b cmd /c "ping -n 2 127.0.0.1 >nul & start http://localhost:4310"
node serve.mjs
pause
