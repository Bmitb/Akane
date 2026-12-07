@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0ops\windows.ps1" close %*
exit /b %errorlevel%
