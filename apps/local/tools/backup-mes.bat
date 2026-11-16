@echo off
setlocal EnableExtensions
cd /d "%~dp0\.."

if not exist "launcher.exe" (
    echo launcher.exe not found in:
    echo   %cd%
    echo.
    echo Run this from the client package folder ^(the one that contains launcher.exe^),
    echo not from the source repo tools folder.
    echo.
    pause
    exit /b 1
)

if not exist "data\app.sqlite" (
    echo No SQLite database found at data\app.sqlite.
    echo This procedure is SQLite-only. It does not back up SQL Server.
    echo.
    pause
    exit /b 1
)

if not exist "node-runtime\node.exe" (
    echo node-runtime\node.exe not found. Package may be incomplete.
    echo.
    pause
    exit /b 1
)

if not exist "tools\mes-sqlite-maintenance.cjs" (
    echo tools\mes-sqlite-maintenance.cjs not found. Package may be incomplete.
    echo.
    pause
    exit /b 1
)

echo.
echo === MES SQLite Backup ===
echo Install: %cd%
echo.
echo Stop MES for THIS install first: close the launcher console and ensure
echo leftover node-runtime\node.exe for this folder is not running.
echo Unrelated MES installs on this PC do not need to be stopped.
echo Destination MUST be outside this install folder ^(e.g. D:\MES-Backups^).
echo.
echo This backs up SQLite only. It does not back up SQL Server or migrate
echo between database engines. Do not relaunch MES until backup finishes.
echo.

set /p DEST=Enter backup destination folder: 
if "%DEST%"=="" (
    echo No destination entered. Aborted.
    pause
    exit /b 1
)

echo.
echo Creating backup...
"node-runtime\node.exe" "tools\mes-sqlite-maintenance.cjs" backup --install "%cd%" --dest "%DEST%"
set ERR=%ERRORLEVEL%
echo.
if not "%ERR%"=="0" (
    echo Backup FAILED. Previous successful backups were left untouched.
    pause
    exit /b %ERR%
)

echo Treat the backup folder as confidential ^(secrets, tokens, license reference^).
echo.
pause
exit /b 0
