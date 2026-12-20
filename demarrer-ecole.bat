@echo off
setlocal
title Kinta Ecole (port 3200)
cd /d "%~dp0kinta-backend"
if not exist node_modules (
  echo Premiere installation des dependances...
  call npm.cmd install
)
echo Kinta Ecole : http://localhost:3200
echo Premiere connexion : admin / kinta2026 (mot de passe a changer)
echo Les professeurs se connectent avec l adresse IP de cet ordinateur sur le Wi-Fi, port 3200.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3200"
node src\server.js
endlocal
