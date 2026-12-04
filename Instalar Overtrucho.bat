@echo off
setlocal
cd /d "%~dp0"
echo === Instalador de Overtrucho (AI / AE / PS) ===

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: No se encontro Node.js en el sistema. Instalalo desde https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias de Node...
  call npm.cmd install
  if errorlevel 1 (
    echo ERROR: Fallo npm install.
    pause
    exit /b 1
  )
)

node scripts\install-all.js
if errorlevel 1 (
  echo ERROR: La instalacion fallo.
  pause
  exit /b 1
)

echo.
echo Listo! Ya podes abrir Overtrucho en Illustrator, After Effects y Photoshop.
pause
