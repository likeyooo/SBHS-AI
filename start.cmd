@echo off
setlocal
cd /d "%~dp0"
set "NODE_BIN=node"
where.exe node >nul 2>nul
if errorlevel 1 set "NODE_BIN=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%NODE_BIN%" -e "const [major,minor]=process.versions.node.split('.').map(Number); if(major<24 || major===24 && minor<13) process.exit(1)" >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24.13 or newer, then run this file again.
  pause
  exit /b 1
)
echo Open the address below in your browser. Keep this window open while using SBHS-AI.
if exist .env (
  "%NODE_BIN%" --env-file=.env server.mjs
) else (
  "%NODE_BIN%" server.mjs
)
if errorlevel 1 pause
