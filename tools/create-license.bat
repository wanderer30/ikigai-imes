@echo off
setlocal enabledelayedexpansion
rem VENDOR-ONLY tool. Requires the private signing key (licensing\private\)
rem and the source repo. Never copy this file or licensing\private\ into a
rem client delivery folder (dist-client\).

cd /d "%~dp0\.."

echo ============================================
echo  Issue a new client license
echo ============================================
echo.

set /p CLIENT_NAME=Client name (e.g. Acme Manufacturing):
if "%CLIENT_NAME%"=="" (
    echo Client name is required.
    exit /b 1
)

rem If create-client-package.bat already built a package for this client,
rem pick up the intended expiry recorded in its client-info.txt.
for /f "delims=" %%E in ('node tools\read-intended-expiry.cjs "%CLIENT_NAME%" 2^>nul') do set RECORDED_EXPIRES=%%E
if defined RECORDED_EXPIRES (
    echo Found recorded intended expiry for this client: !RECORDED_EXPIRES!
)

set /p FINGERPRINT=Machine fingerprint (from client running fingerprint.bat):
if "%FINGERPRINT%"=="" (
    echo Fingerprint is required.
    exit /b 1
)

if defined RECORDED_EXPIRES (
    echo Press Enter to use it, or type a different date.
)
set /p EXPIRES=Expiry date YYYY-MM-DD:
if "!EXPIRES!"=="" set EXPIRES=!RECORDED_EXPIRES!
if "!EXPIRES!"=="" (
    echo Expiry date is required.
    exit /b 1
)

echo.
echo Issuing license...
echo.

call npx tsx tools\issue-license.ts --client "%CLIENT_NAME%" --fingerprint "%FINGERPRINT%" --expires "!EXPIRES!"

echo.
if errorlevel 1 (
    echo License issuance failed. See error above.
) else (
    echo Done. Under licensing\issued\^<client-slug^>\ you'll find license-key.txt —
    echo send the client that file and have them drop it into the "licenses" folder
    echo inside their package, next to launcher.exe. No renaming needed.
    echo.
    echo If you haven't built their .exe package yet, run tools\create-client-package.bat
)

pause
