@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if not errorlevel 1 (
    node server.mjs
    goto end
)
set "KMA_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%KMA_NODE%" (
    "%KMA_NODE%" server.mjs
    goto end
)
echo Cai Node.js 22 tro len, sau do chay lai start.cmd.
:end
pause
