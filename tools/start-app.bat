@echo off
rem Ships to the client. Starts launcher.exe in its own window and opens
rem the app in the default browser once the server has had time to boot.
cd /d "%~dp0"

start "Digital Paperwork" launcher.exe

timeout /t 5 /nobreak >nul

start "" http://localhost:3000
