@echo off
title Quick Transfer
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org then run this again.
  pause
  exit /b
)
start "" http://localhost:4747
node server.js
pause
