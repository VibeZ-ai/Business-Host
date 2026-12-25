@echo off
title Offline Business Ledger — Multi-Tenant Server
cd /d "%~dp0"
echo Starting Offline Business Ledger...
echo   Admin Login ID : Darkness
echo   Auth Database  : data\auth.db
echo   User Databases : data\users\ (strictly isolated per account)
echo.
if exist "%~dp0backend\cpp\ledger_server.exe" (
  echo Launching compiled C++ backend...
  start "" http://127.0.0.1:8080/
  "%~dp0backend\cpp\ledger_server.exe" --port 8080 --root "%~dp0"
  goto :end
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -OpenBrowser
:end
pause
