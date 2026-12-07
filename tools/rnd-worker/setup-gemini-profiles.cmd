@echo off
setlocal
cd /d "%~dp0"

echo.
echo === Draft My Hair - Gemini Profile Linker ===
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not on PATH.
  exit /b 1
)

if not exist "node_modules\.bin\tsx.cmd" (
  echo Installing R&D worker dependencies...
  call npm install
  if errorlevel 1 exit /b 1
)

if not exist ".env" (
  echo ERROR: tools\rnd-worker\.env is missing.
  echo The linker must load the same effective profile registry as the worker.
  exit /b 1
)

echo Using the effective profile registry selected by RND_GEMINI_PROFILES_FILE in .env.
call node --env-file=.env --import tsx link-gemini-profiles.ts %*
set EXIT_CODE=%ERRORLEVEL%

echo.
echo Gemini profile linker exited with code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
