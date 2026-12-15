@echo off
setlocal
cd /d "%~dp0..\.."
node scripts\visual-replay\run.mjs live
set "status=%errorlevel%"
pause
exit /b %status%
