@echo off
setlocal
cd /d "%~dp0..\.."
set "GRIDLOCK_JOIN_REPLAY=1"
node scripts\visual-replay\pair.mjs
set "status=%errorlevel%"
pause
exit /b %status%
