@echo off
setlocal EnableExtensions
title Create Pull Request - Manohar Portfolio
cd /d "%~dp0"

echo =======================================================
echo   Manohar Portfolio - Push Branch ^& Open GitHub PR
echo =======================================================
echo.

for /f "delims=" %%B in ('git rev-parse --abbrev-ref HEAD') do set "PR_BRANCH=%%B"
if /i "%PR_BRANCH%"=="main" (
    for /f %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do set "PR_BRANCH=release/deploy-%%T"
    echo Currently on main. Creating branch %PR_BRANCH%...
    git checkout -b "%PR_BRANCH%"
    if errorlevel 1 goto :failed
)

echo 1. Checking build before creating PR...
call npm run build
if errorlevel 1 goto :failed

echo.
set "MSG="
set /p MSG="Enter PR commit message (ENTER = release: portfolio update): "
if "%MSG%"=="" set "MSG=release: portfolio update"
set "MSG=%MSG:"=%"

echo.
echo 2. Staging and committing changes on %PR_BRANCH%...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
    if errorlevel 1 goto :failed
)

echo.
echo 3. Pushing %PR_BRANCH% to GitHub...
git push -u origin "%PR_BRANCH%"
if errorlevel 1 goto :failed

echo.
echo =======================================================
echo   [SUCCESS] Branch pushed! Opening PR targeting main...
echo =======================================================
start "" "https://github.com/Manohar12095/Manohar_Portfolio_New/compare/main...%PR_BRANCH%?expand=1"
echo.
pause
exit /b 0

:failed
echo.
echo [FAILED] Could not prepare/push Pull Request.
pause
exit /b 1
