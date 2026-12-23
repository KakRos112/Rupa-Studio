@echo off
cd /d "%~dp0"
title Rupa Studio
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Pasang Node.js 24 terlebih dahulu.
  pause
  exit /b 1
)
if not exist node_modules\sharp (
  call npm.cmd ci
  if errorlevel 1 (
    echo Instalasi dependensi gagal.
    pause
    exit /b 1
  )
)
node server.js --open
if errorlevel 1 pause
