@echo off
setlocal
cd /d "%~dp0"

echo.
echo === DraftMyHair R&D Transport-Only Worker ===
echo Directory: %CD%
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or not on PATH.
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm is not installed or not on PATH.
  exit /b 1
)

if not exist ".env" (
  echo ERROR: tools\rnd-worker\.env is missing.
  echo Configure the approved Preview origin and worker token before continuing.
  exit /b 1
)

set "RND_WORKER_MODE=transport"
echo Mode forced to transport. Gemini, Playwright, Qwen, Gemma and Hindsight are not initialized.
echo This is a one-shot JSON receipt test; it does not generate images.
echo.

call npm start
set EXIT_CODE=%ERRORLEVEL%

echo.
echo Transport-only worker stopped with exit code %EXIT_CODE%.
exit /b %EXIT_CODE%
