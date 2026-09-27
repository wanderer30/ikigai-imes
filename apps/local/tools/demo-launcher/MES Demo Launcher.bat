@echo off
setlocal
cd /d "%~dp0"
title IKIGAI MES Demo
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0mes-demo-launcher.ps1"
set EXITCODE=%ERRORLEVEL%
if not "%EXITCODE%"=="0" exit /b %EXITCODE%
exit /b 0
