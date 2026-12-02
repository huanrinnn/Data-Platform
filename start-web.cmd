@echo off
chcp 65001 >nul
rem ============================================================
rem qdata-console (前端 82)
rem 依赖 node_modules；首次或依赖变更后先跑 npm install
rem ============================================================
cd /d "%~dp0qdata-console"
call npm run dev
pause
