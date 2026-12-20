@echo off
setlocal
title Kinta Ecole - Restaurer une sauvegarde
cd /d "%~dp0kinta-backend"
netstat -an | findstr /r /c:":3200 .*LISTENING" >nul
if not errorlevel 1 (
  echo Kinta Ecole est encore ouvert. Fermez sa fenetre noire, puis relancez ce fichier.
  pause
  exit /b 1
)
if not exist node_modules call npm.cmd install
echo Branchez la cle USB de sauvegarde.
set "D="
set /p "D=Lettre ou dossier de la cle (exemple E:\) : "
if not defined D exit /b 1
set "D=%D:"=%"
if "%D:~-1%"==":" set "D=%D%\"
if "%D:~-1%"=="\" set "D=%D%."
node outils\restaurer.js "%D%"
pause
endlocal
