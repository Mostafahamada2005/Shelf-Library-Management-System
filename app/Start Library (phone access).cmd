@echo off
if not exist "%~dp0server.cjs" goto missing_files
if not exist "%~dp0store.cjs" goto missing_files
if not exist "%~dp0public\index.html" goto missing_files
if not exist "%~dp0public\client.js" goto missing_files
if not exist "%~dp0public\style.css" goto missing_files
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS, then run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\jsqr\package.json" (
  echo Installing required packages. Internet is needed on the first run.
  call npm ci --omit=dev
  if errorlevel 1 (
    echo Package installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo Phone mode: phones on the same Wi-Fi can open the address printed below.
echo Your demo passwords will appear below on the first run.
node server.cjs --lan
set "libraryExitCode=%errorlevel%"
pause
exit /b %libraryExitCode%

:missing_files
echo The application files are missing from this folder.
echo.
echo Extract the ENTIRE Shelf_3_Complete_Project ZIP before starting.
echo Right-click the ZIP, choose Extract All, and select a folder on D:.
echo In the extracted folder, open app, then double-click Start Library.cmd.
echo Keep server.cjs, store.cjs, and the public folder beside this launcher.
echo.
pause
exit /b 1
