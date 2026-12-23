@echo off
setlocal
title Kinta Ecole - Nouvelle ecole (port 3201)
set "PORT=3201"
set "NODE_ENV=production"
set "ALLOW_BOUTIQUE_REGISTRATION=true"
set "ALLOW_TEST_CLOCK=true"
set "KINTA_CLE_LOCALE=true"
set "DB_PATH=%~dp0kinta-backend\database\kinta-new.db"
set "INITIAL_ADMIN_PASSWORD="
cd /d "%~dp0kinta-backend"
if not exist node_modules call npm.cmd install
echo Nouvelle ecole : http://localhost:3201
echo Base separee : %DB_PATH%
echo.
node src\server.js
endlocal
