@echo off
setlocal enabledelayedexpansion
rem VENDOR-ONLY tool. Builds a full no-Docker client delivery package
rem (launcher.exe + portable Node runtime + compiled app, no source code).
rem Run this from the source repo. Requires Node.js and npm installed.
rem
rem This does NOT issue a license yet — that needs the client's machine
rem fingerprint, which doesn't exist until they run tools\fingerprint.bat
rem from inside the package this creates. Once they send you that value,
rem run tools\create-license.bat to finish licensing them.

cd /d "%~dp0\.."

echo ============================================
echo  Create a new client package
echo ============================================
echo.

set /p CLIENT_NAME=Client name (e.g. Acme Manufacturing):
if "%CLIENT_NAME%"=="" (
    echo Client name is required.
    exit /b 1
)

set /p EXPIRES=Intended expiry date (YYYY-MM-DD, optional, press Enter to skip):

echo.
echo The build needs several GB of scratch space (dependency install + build
echo cache + compiled output) before the final package is assembled.
set /p BUILD_DRIVE=Drive to build on, e.g. C, D, F (default C):
if "%BUILD_DRIVE%"=="" set BUILD_DRIVE=C

echo.
echo Building package for "%CLIENT_NAME%" on drive %BUILD_DRIVE%:...
echo This installs dependencies and runs a full production build — it can take several minutes.
echo.

set EXPIRES_ARG=
if not "%EXPIRES%"=="" set EXPIRES_ARG=--expires "%EXPIRES%"

call npx tsx tools\build-exe.ts --client "%CLIENT_NAME%" %EXPIRES_ARG% --drive "%BUILD_DRIVE%"

echo.
if errorlevel 1 (
    echo Package build failed. See error above.
) else (
    echo Done. Package is under "client packages\%CLIENT_NAME%"
    echo.
    echo Next steps:
    echo   1. Send the whole package folder to the client.
    echo   2. Have them double-click tools\fingerprint.bat and send you the printed value.
    echo   3. Run tools\create-license.bat with that fingerprint and an expiry date
    echo      to issue their license key.
)

pause
