@echo off
setlocal
REM Simulate Raspberry Pi production counts against the local MES API.
REM Usage:
REM   simulate-production.bat 100 1
REM   simulate-production.bat continuous 1

cd /d "%~dp0\..\.."

set COUNT=%~1
set INTERVAL=%~2

if "%COUNT%"=="" (
  echo Usage: simulate-production.bat ^<count^|continuous^> [intervalSeconds]
  echo Example: simulate-production.bat 100 1
  exit /b 1
)

if /I "%COUNT%"=="continuous" (
  if "%INTERVAL%"=="" set INTERVAL=1
  pnpm exec tsx tools/pi-simulator/simulate-production.ts --continuous %INTERVAL%
) else (
  if "%INTERVAL%"=="" set INTERVAL=1
  pnpm exec tsx tools/pi-simulator/simulate-production.ts %COUNT% %INTERVAL%
)

endlocal
