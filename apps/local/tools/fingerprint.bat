@echo off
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
launcher.exe --fingerprint
if errorlevel 1 (
    echo.
    echo Fingerprint command failed.
    pause
    exit /b 1
)
