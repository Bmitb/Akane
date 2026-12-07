@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0ops\windows.ps1" check %*
exit /b %errorlevel%
