@echo off
rem Double-click to play. "run.cmd mock" practises with fake images, free.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" %*
pause
