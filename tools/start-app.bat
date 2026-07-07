@echo off
rem Ships to the client. Starts launcher.exe in its own window.
rem launcher.exe opens the app in the default browser automatically once
rem the server is actually ready (no more guessing with a fixed delay).
cd /d "%~dp0"

start "Digital Paperwork" launcher.exe
