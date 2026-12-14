@echo off
setlocal
if not exist "%~dp0node_modules\playwright-core\package.json" (
    echo Abre primero Instalar MarketingIA.cmd
    pause
    exit /b 1
)
node "%~dp0integraciones\meet\reunion.cjs" --preparar-cuenta
if errorlevel 1 (
    pause
    exit /b 1
)
