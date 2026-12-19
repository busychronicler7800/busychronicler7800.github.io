@echo off
chcp 65001 > nul
setlocal

set "REPO_DIR=C:\workspace\repos\busychronicler7800.github.io"
set "ENV_FILE=C:\workspace\tools\.env"
set "LOG_FILE=%TEMP%\bc7800_kiwoom_intraday.log"

if exist "%ENV_FILE%" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%ENV_FILE%") do (
    if not "%%A"=="" set "%%A=%%B"
  )
)

echo [%date% %time%] Starting Kiwoom intraday snapshot >> "%LOG_FILE%"
python -u "%REPO_DIR%\scripts\sync_kiwoom.py" --intraday --interval-delay 1.2 >> "%LOG_FILE%" 2>&1
echo [%date% %time%] Exit code: %errorlevel% >> "%LOG_FILE%"

endlocal
