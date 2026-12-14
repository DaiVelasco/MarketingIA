@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0herramientas\instalar-windows.ps1" %*
set "resultado=%errorlevel%"
if /i not "%~1"=="-SinInteraccion" pause
exit /b %resultado%
