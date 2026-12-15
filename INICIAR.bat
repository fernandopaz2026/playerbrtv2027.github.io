@echo off
chcp 65001 >nul
title Vibe IPTV
cd /d "%~dp0"

echo.
echo  ==========================================
echo    Vibe IPTV - iniciando o player local
echo  ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [ERRO] Node.js nao encontrado.
  echo.
  echo  Instale o Node.js LTS em https://nodejs.org e execute este arquivo de novo.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo  Primeira execucao: instalando dependencias...
  echo  Isso pode levar alguns minutos.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo  [ERRO] Falha ao instalar as dependencias. Verifique sua internet.
    pause
    exit /b 1
  )
)

echo.
echo  Abrindo o navegador em http://localhost:5188
echo  Para encerrar, feche esta janela ou pressione Ctrl+C.
echo.

call npm run dev -- --port 5188 --open

pause
