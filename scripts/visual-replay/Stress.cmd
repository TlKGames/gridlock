@echo off
setlocal
cd /d "%~dp0..\.."
set "REPLAY_OUTPUT=..\Gridlock-stress-%RANDOM%-%RANDOM%"
mkdir "%REPLAY_OUTPUT%" || exit /b 1
node scripts\visual-replay\run.mjs stress
set "status=%errorlevel%"
tar.exe -a -cf "%REPLAY_OUTPUT%.zip" -C "%REPLAY_OUTPUT%" .
if errorlevel 1 (
  echo Keep the folder %REPLAY_OUTPUT%
  exit /b 1
)
echo Saved %REPLAY_OUTPUT%.zip
exit /b %status%
