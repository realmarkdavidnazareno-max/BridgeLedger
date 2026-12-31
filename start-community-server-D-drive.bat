@echo off
setlocal
title BridgeLedger Free Laptop Server ($0 Billing)

cd /d "%~dp0"
if not exist "%~dp0package.json" (
  echo.
  echo [ERROR] Put this .bat file INSIDE your downloaded BridgeLedger project folder
  echo         ^(next to package.json and server.ts^), then double-click it.
  echo.
  pause
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [ERROR] Node.js is not installed yet.
  echo         Install Node.js LTS from https://nodejs.org then run this file again.
  echo.
  pause
  exit /b 1
)

REM Store ALL Personal Ledger, Couples 365, Community & Media Vault permanently on D: (fallback to project folder if no D: drive)
if exist "D:\" (set "LAPTOP_DB_DIR=D:\BudgetLedger-Data") else (set "LAPTOP_DB_DIR=%~dp0laptop-db")
set "PORT=3000"
set "NODE_ENV=production"

if not exist "%LAPTOP_DB_DIR%" (
  echo Creating data folder at %LAPTOP_DB_DIR%...
  mkdir "%LAPTOP_DB_DIR%"
)

echo ============================================================================
echo  BridgeLedger Free Laptop Server ($0 Billing, No Card Needed)
echo  - Permanent Data Folder: %LAPTOP_DB_DIR%
echo  - Local URL: http://localhost:3000
echo  - Admin Console: http://localhost:3000/admin
echo ============================================================================

if not exist "%~dp0node_modules" (
  echo [1/2] Installing dependencies (first run only)...
  call npm install
)

if not exist "%~dp0dist\index.html" (
  echo [2/2] Building production app bundle...
  call npm run build
)

where cloudflared >nul 2>&1
if errorlevel 1 (
  echo.
  echo [TIP] For a free public HTTPS link (no card/no account), install Cloudflare Tunnel once:
  echo       winget install --id Cloudflare.cloudflared
  echo       Then click "Start Free Public Link" inside http://localhost:3000/admin
  echo.
) else (
  echo [TIP] Cloudflare Tunnel detected. Start/stop your free public link directly inside http://localhost:3000/admin
)

echo Starting production server on http://localhost:3000 ...
call npm start
pause
