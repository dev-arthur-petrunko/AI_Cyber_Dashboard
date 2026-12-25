@echo off
REM ============================================================
REM  CYBER SENTINEL — стартовый скрипт (backend + frontend)
REM  Backend : http://127.0.0.1:8010
REM  Frontend: http://localhost:3001
REM  FIX 12/2026: старый cd вёл в несуществующий путь
REM  "ua-cyber-dashboard — копия – копія" — скрипт не работал.
REM ============================================================
setlocal
cd /d "%~dp0"

echo [1/2] Backend (FastAPI, port 8010)...
start "CYBER SENTINEL - backend" cmd /k "cd /d "%~dp0" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010"

echo [2/2] Frontend (Next.js, port 3001)...
cd /d "%~dp0frontend"
start "CYBER SENTINEL - frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev -- -p 3001"

echo.
echo Открой http://localhost:3001 (frontend) — backend на http://127.0.0.1:8010
timeout /t 5 >nul
