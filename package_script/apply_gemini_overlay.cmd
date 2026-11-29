@echo off
cd /d "%~dp0.."
set SRC=%~1
if "%SRC%"=="" set /p SRC=Gemini zip or folder path: 
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply_gemini_overlay.ps1" -Source "%SRC%"
echo.
echo [提示] 本脚本只覆盖代码，不会编译运行。
echo [提示] 覆盖+编译+启动请用:  .\apply-and-build.ps1 "%SRC%"
echo.
pause
