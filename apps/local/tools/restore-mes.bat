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
echo === MES SQLite Restore ===
echo Install: %cd%
echo.
echo WARNING: This replaces data\app.sqlite ^(and companion files when present^).
echo Stop MES for THIS install and keep it stopped until restore finishes.
echo Close the launcher console; ensure leftover node-runtime\node.exe is gone.
echo Do NOT relaunch MES mid-restore.
echo.
echo This procedure is SQLite-only. It does not restore SQL Server and does not
echo migrate SQLite to SQL Server.
echo.
echo Windows must release the SQLite lock before replacing the live DB file.
echo The helper re-checks processes immediately before replace; a residual race
echo remains if something starts MES anyway — keep MES stopped.
echo.
echo If the PC crashes mid-restore, do NOT start launcher.exe. Copy files from
echo data\pre-restore-* back over data\ ^(see docs\BACKUP_RESTORE.md^).
echo.
echo After restore on a different PC you may need:
echo   - License reactivation ^(machine-bound^)
echo   - Pi device token reconfiguration ^(data\pi-device-token.txt^)
echo.
echo A copy of the current database is kept under data\pre-restore-... until
echo you confirm the restore worked.
echo.

set /p FROM=Enter full path to a verified MES-backup-YYYYMMDD-HHMMSS folder: 
if "%FROM%"=="" (
    echo No backup folder entered. Aborted.
    pause
    exit /b 1
)

echo.
set /p CONFIRM=Type RESTORE to continue: 
if /I not "%CONFIRM%"=="RESTORE" (
    echo Aborted.
    pause
    exit /b 1
)

echo.
echo Restoring...
"node-runtime\node.exe" "tools\mes-sqlite-maintenance.cjs" restore --install "%cd%" --from "%FROM%"
set ERR=%ERRORLEVEL%
echo.
if not "%ERR%"=="0" (
    echo Restore FAILED. Live files were rolled back when possible.
    echo Check data\pre-restore-* if you need the previous copy.
    pause
    exit /b %ERR%
)

echo Start launcher.exe only after confirming the restore looks correct.
echo.
pause
exit /b 0
