@echo off
setlocal EnableExtensions
cd /d "%~dp0\.."

REM Runs mes-sqlite-maintenance tests under the exact packaged Node 22.20.0 runtime.
set "NODE220=%CD%\.tmp-node-22.20.0\node-v22.20.0-win-x64\node.exe"
if not exist "%NODE220%" (
  echo Portable Node 22.20.0 not found at:
  echo   %NODE220%
  echo.
  echo Download once from apps\local:
  echo   powershell -NoProfile -Command "New-Item -ItemType Directory -Force .tmp-node-22.20.0 | Out-Null; Invoke-WebRequest https://nodejs.org/dist/v22.20.0/node-v22.20.0-win-x64.zip -OutFile .tmp-node-22.20.0\node.zip; Expand-Archive .tmp-node-22.20.0\node.zip -DestinationPath .tmp-node-22.20.0 -Force"
  exit /b 1
)

for /f "delims=" %%V in ('"%NODE220%" -p "process.versions.node"') do set "GOT=%%V"
if /I not "%GOT%"=="22.20.0" (
  echo Expected Node 22.20.0, got %GOT%
  exit /b 1
)

echo Using packaged Node %GOT%
set "TSX=%CD%\node_modules\tsx\dist\cli.mjs"
if not exist "%TSX%" (
  echo tsx not found at %TSX%. Run pnpm install in apps\local first.
  exit /b 1
)

"%NODE220%" "%TSX%" --test tools\mes-sqlite-maintenance.test.ts
exit /b %ERRORLEVEL%
