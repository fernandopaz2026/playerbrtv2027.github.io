@echo off
chcp 65001 >nul
title Vibe IPTV - Proxy local (opcional)
cd /d "%~dp0"

echo.
echo  ==========================================
echo    Vibe IPTV - proxy local OPCIONAL
echo  ==========================================
echo.
echo  Use apenas se algum provedor bloquear a lista por CORS.
echo  Depois de iniciar, ative em Configuracoes -^> Rede e proxy.
echo  Mantenha esta janela aberta enquanto usar o proxy.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [ERRO] Node.js nao encontrado. Instale em https://nodejs.org
  pause
  exit /b 1
)

node server\proxy.mjs
pause
