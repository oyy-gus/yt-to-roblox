@echo off
cd /d "%~dp0"
title Maxistrong - YouTube to Roblox

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js belum terinstal. Silakan instal Node.js 20+ terlebih dahulu: https://nodejs.org
  pause
  exit /b 1
)

where python >nul 2>&1
if errorlevel 1 (
  echo [PERINGATAN] Python tidak ditemukan. Pastikan Python 3 + yt-dlp sudah terinstal.
) else (
  python -m yt_dlp --version >nul 2>&1
  if errorlevel 1 (
    echo Menginstal yt-dlp...
    python -m pip install -U yt-dlp
  )
)

if not exist ".env" (
  echo Membuat file .env...
  (
    echo PORT=5000
    echo NODE_ENV=development
    echo FRONTEND_URL=http://localhost:5000
    echo TEMP_DIR=./tmp
    echo MAX_CONCURRENT_JOBS=3
    echo MAX_PLAYLIST_ENTRIES=50
    echo MAX_PROCESSING_DURATION_SEC=600
    echo TEMP_FILE_EXPIRATION_HOURS=2
    echo LOG_LEVEL=info
    echo DEV_MOCK_MODE=false
    echo ROBLOX_CLIENT_ID=
    echo ROBLOX_CLIENT_SECRET=
    echo ROBLOX_REDIRECT_URI=http://localhost:5000/api/roblox/oauth/callback
  ) > ".env"
)

if not exist "node_modules" (
  echo Menginstal dependensi npm...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install gagal.
    pause
    exit /b 1
  )
)

if not exist ".next" (
  echo Membangun aplikasi Next.js...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] npm run build gagal.
    pause
    exit /b 1
  )
)

echo Menjalankan server di http://localhost:5000 ...
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:5000"
call npm start
pause
