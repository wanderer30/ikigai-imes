@echo off
setlocal enabledelayedexpansion
rem VENDOR-ONLY tool. Requires the private signing key (licensing\private\)
rem and the source repo. Never copy this file or licensing\private\ into a
rem client delivery folder (client packages\).

cd /d "%~dp0\.."

echo ============================================
echo  Issue a new client license
echo ============================================
echo.

set /p CLIENT_NAME=Client name (e.g. Acme Manufacturing):
if "%CLIENT_NAME%"=="" (
    echo Client name is required.
    goto :fail
)

rem If create-client-package.bat already built a package for this client,
rem pick up the intended expiry recorded in its client-info.txt.
for /f "delims=" %%E in ('node tools\read-intended-expiry.cjs "%CLIENT_NAME%" 2^>nul') do set RECORDED_EXPIRES=%%E
if defined RECORDED_EXPIRES (
    echo Found recorded intended expiry for this client: !RECORDED_EXPIRES!
)

echo.
echo You need the machine fingerprint first ^(from tools\fingerprint.bat on the
echo client PC — or on this PC if you are testing locally^).
echo.
set /p FINGERPRINT=Machine fingerprint:
if "%FINGERPRINT%"=="" (
    echo Fingerprint is required. Run tools\fingerprint.bat first and paste the value here.
    goto :fail
)

if defined RECORDED_EXPIRES (
    echo Press Enter to use recorded expiry !RECORDED_EXPIRES!, or type a different date.
) else (
    echo Enter an expiry date as YYYY-MM-DD ^(e.g. 2027-12-31^). Do not leave blank.
)
set /p EXPIRES=Expiry date YYYY-MM-DD:
if "!EXPIRES!"=="" set EXPIRES=!RECORDED_EXPIRES!
if "!EXPIRES!"=="" (
    echo Expiry date is required. Type a date like 2027-12-31, then press Enter.
    goto :fail
)

echo.
echo Issuing license...
echo.

call npx tsx tools\issue-license.ts --client "%CLIENT_NAME%" --fingerprint "%FINGERPRINT%" --expires "!EXPIRES!"

echo.
if errorlevel 1 (
    echo License issuance failed. See error above.
    goto :fail
)

echo Done. Under licensing\issued\^<client-slug^>\ you'll find license-key.txt —
echo send the client that file and have them drop it into the "licenses" folder
echo inside their package, next to launcher.exe. No renaming needed.
echo.
echo If you haven't built their .exe package yet, run tools\create-client-package.bat
echo.
pause
exit /b 0

:fail
echo.
pause
exit /b 1
