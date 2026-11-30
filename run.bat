@echo off
setlocal EnableExtensions EnableDelayedExpansion
title ASCII Garden
cd /d "%~dp0"
set "APPDIR=%~dp0node_modules\electron\dist\"

rem ---- requirements -------------------------------------------------------
where node >nul 2>&1 || (echo [!] Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
set "HAS_GIT=1"
where git >nul 2>&1 || set "HAS_GIT=0"
if not exist ".git" set "HAS_GIT=0"

set "NEED_INSTALL=0"
if not exist "node_modules\electron\dist\electron.exe" set "NEED_INSTALL=1"

rem ---- update check -------------------------------------------------------
if "%HAS_GIT%"=="0" (
  echo [i] Git or repository not found - skipping update check.
  goto install
)
echo [i] Checking for updates...
git fetch --quiet 2>nul || (echo [!] Could not reach the update server - skipping. & goto install)
git rev-parse --abbrev-ref --symbolic-full-name "@{u}" >nul 2>&1 || (echo [i] No upstream branch set - skipping. & goto install)

set "BEHIND=0"
for /f %%c in ('git rev-list --count "HEAD..@{u}"') do set "BEHIND=%%c"
if "%BEHIND%"=="0" (
  echo [i] You are up to date.
  goto install
)

echo.
echo [*] An update is available ^(%BEHIND% new commit^(s^)^):
git --no-pager log --oneline "HEAD..@{u}"
echo.
choice /c YN /m "Do you want to update now"
if errorlevel 2 goto install

call :closeapp
echo [i] Removing old files...
if exist "node_modules" rmdir /s /q "node_modules"
if exist "dist" rmdir /s /q "dist"
rem match the remote exactly (also survives rewritten history);
rem your pond is saved in %%APPDATA%%, not here, so it is kept
echo [i] Applying update...
git reset --hard --quiet "@{u}" || (echo [!] Update failed. & pause & exit /b 1)
set "NEED_INSTALL=1"

rem ---- install ------------------------------------------------------------
:install
if "%NEED_INSTALL%"=="1" (
  echo [i] Installing dependencies, this can take a minute...
  call npm install --no-audit --no-fund || (echo [!] npm install failed. & pause & exit /b 1)
)

rem newer npm versions may block install scripts; fetch the Electron binary directly if so
if not exist "node_modules\electron\dist\electron.exe" if exist "node_modules\electron\install.js" (
  echo [i] Downloading Electron...
  node "node_modules\electron\install.js"
)

rem ---- launch -------------------------------------------------------------
if not exist "node_modules\electron\dist\electron.exe" (echo [!] Electron is missing - try deleting node_modules and run again. & pause & exit /b 1)
call :closeapp
echo [i] Launching ASCII Garden ^(Alt+X to interact, tray icon to quit^)...
start "" "node_modules\electron\dist\electron.exe" . %*
exit /b 0

rem ---- helpers ------------------------------------------------------------
:closeapp
call :isrunning
if "%RUNNING%"=="0" exit /b 0
echo [i] Closing the running ASCII Garden...
rem ask it nicely first so it saves the pond
if exist "%APPDIR%electron.exe" start "" /wait "%APPDIR%electron.exe" . --quit
for /l %%n in (1,1,10) do (
  call :isrunning
  if "!RUNNING!"=="0" exit /b 0
  timeout /t 1 /nobreak >nul
)
echo [i] Still running - forcing it to close...
powershell -NoProfile -Command "Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '%APPDIR%*' } | Stop-Process -Force"
timeout /t 2 /nobreak >nul
exit /b 0

:isrunning
set "RUNNING=0"
for /f %%c in ('powershell -NoProfile -Command "@(Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '%APPDIR%*' }).Count"') do set "RUNNING=%%c"
exit /b 0
