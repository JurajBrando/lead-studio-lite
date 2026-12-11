@echo off
REM Lead Studio Lite - Easy Launcher
REM Checks for Python and starts the app with helpful messages
cd /d "%~dp0"

echo Checking for Python...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo ERROR: Python is not installed or not in your PATH.
    echo.
    echo Please install Python 3.9 or newer from: https://www.python.org/downloads/
    echo IMPORTANT: Check "Add Python to PATH" during installation.
    echo.
    pause
    exit /b 1
)

echo Python found. Starting Lead Studio Lite...
echo.
echo The app will open in its own window.
echo Keep this console window open - closing it will stop the app.
echo.
pythonw leadstudio.py %*
exit /b 0
