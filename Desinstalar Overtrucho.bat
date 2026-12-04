@echo off
setlocal
cd /d "%~dp0"
echo === Desinstalador de Overtrucho (AI / AE / PS) ===

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: No se encontro Node.js en el sistema.
  pause
  exit /b 1
)

node scripts\uninstall-all.js
echo.
pause
