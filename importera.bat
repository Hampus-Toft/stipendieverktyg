@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
chcp 65001 >nul
call :setup
if errorlevel 1 goto :end
".venv\Scripts\python.exe" verktyg\importera.py %1

:end
echo.
pause
exit /b

:setup
if exist ".venv\Scripts\python.exe" exit /b 0
echo Forbereder verktyget forsta gangen. Det tar en eller ett par minuter...
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto :nopython
%PY% -m venv .venv
if errorlevel 1 goto :nopython
".venv\Scripts\python.exe" -m pip install --quiet --disable-pip-version-check -r verktyg\requirements.txt
if errorlevel 1 (
  echo Kunde inte installera det som behovs. Kontrollera internetanslutningen och forsok igen.
  rmdir /s /q .venv
  exit /b 1
)
exit /b 0

:nopython
echo Python saknas pa datorn.
echo Installera Python fran https://www.python.org/downloads/
echo Kryssa i "Add python.exe to PATH" under installationen och kor sedan den har filen igen.
exit /b 1
