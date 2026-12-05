@echo off
chcp 65001 >nul
title CrystDo
cd /d "%~dp0"

if not exist "node_modules" (
  echo [1/3] First run: installing dependencies ^(this can take a few minutes^)...
  call npm install
  if errorlevel 1 goto fail
)

if not exist "vendor\electron\electron.exe" (
  echo [2/3] Electron binary not found.
  echo.
  echo   Download the official Windows x64 zip from:
  echo     https://releases.electronjs.org/
  echo   and extract it so that this file exists:
  echo     %~dp0vendor\electron\electron.exe
  echo.
  pause
  exit /b 1
)

echo [3/3] Starting CrystDo...
echo.
echo   Keep this window open while using the app.
echo   Close the app window to quit; this window closes by itself.
echo.
call npm run dev
if errorlevel 1 goto fail
exit /b 0

:fail
echo.
echo Startup failed. Copy everything above and send it back.
pause
exit /b 1
