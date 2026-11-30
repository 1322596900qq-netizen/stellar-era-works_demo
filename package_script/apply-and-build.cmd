@echo off
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage: apply-and-build.cmd ^<zip-or-folder^>
  echo Or:    .\apply-and-build.ps1 D:\Download\xxx.zip
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply-and-build.ps1" %*
exit /b %ERRORLEVEL%
