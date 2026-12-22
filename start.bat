@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Не найден Node.js. Скачай и установи его: https://nodejs.org
  pause
  exit /b
)
start "" http://localhost:3000
node server.js
pause
