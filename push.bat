@echo off
setlocal EnableExtensions
title Deploy to GitHub & Vercel - Manohar Portfolio
cd /d "%~dp0"

echo.
echo ======================================================================
echo   MANOHAR PORTFOLIO - GITHUB DEPLOY, PULL REQUEST ^& VERCEL RELEASE
echo ======================================================================
echo.

where git >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Git is not installed or not in your PATH.
    echo Please install Git from https://git-scm.com/
    pause
    exit /b 1
)

if not exist ".git" (
    echo [ERROR] This folder is not a Git repository.
    pause
    exit /b 1
)

for /f "delims=" %%B in ('git rev-parse --abbrev-ref HEAD') do set "CURRENT_BRANCH=%%B"
echo Active branch: %CURRENT_BRANCH%
echo.
echo [1/5] Checking repository status...
git status -s
echo.

choice /c 123 /n /m "Choose deploy mode: [1] Direct Push to main (Vercel)  [2] Push New PR Branch & Open PR  [3] Cancel: "
set "MODE=%ERRORLEVEL%"
if "%MODE%"=="3" exit /b 0

echo.
choice /c YN /n /m "Run production build test (npm run build) before pushing? [Y/N]: "
if "%ERRORLEVEL%"=="1" (
    echo.
    echo [2/5] Running Vite production build check...
    call npm run build
    if errorlevel 1 (
        echo.
        echo [ABORTED] Build failed. Fix build errors before deploying.
        pause
        exit /b 1
    )
) else (
    echo [2/5] Skipping build check.
)

echo.
set "MSG="
set /p MSG="Enter commit message (Press ENTER for default): "
if "%MSG%"=="" set "MSG=chore: update portfolio and deploy to production"
set "MSG=%MSG:"=%"

if "%MODE%"=="2" goto :pr_flow

:main_flow
echo.
echo [3/5] Switching/ensuring main branch...
if /i not "%CURRENT_BRANCH%"=="main" (
    git checkout main
    if errorlevel 1 goto :failed
)

echo [4/5] Staging and committing changes...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
    if errorlevel 1 goto :failed
) else (
    echo Nothing new to commit; pushing existing commits on main.
)

echo.
echo [5/5] Pushing main branch to GitHub (origin main)...
git push origin main
if errorlevel 1 goto :failed

echo.
echo ======================================================================
echo   [SUCCESS] Committed and pushed to GitHub (origin/main)!
echo   Live Vercel Portfolio: https://manoharportfolio-zeta.vercel.app
echo ======================================================================
echo.
pause
exit /b 0

:pr_flow
echo.
set "PR_BRANCH="
for /f %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do set "STAMP=%%T"
set /p PR_BRANCH="Enter PR branch name (ENTER = release/deploy-%STAMP%): "
if "%PR_BRANCH%"=="" set "PR_BRANCH=release/deploy-%STAMP%"

echo [3/5] Checking out branch %PR_BRANCH%...
git show-ref --verify --quiet "refs/heads/%PR_BRANCH%"
if %ERRORLEVEL% equ 0 (
    git checkout "%PR_BRANCH%"
) else (
    git checkout -b "%PR_BRANCH%"
)
if errorlevel 1 goto :failed

echo [4/5] Staging and committing changes...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
    if errorlevel 1 goto :failed
) else (
    echo Nothing new to commit; pushing branch %PR_BRANCH%.
)

echo.
echo [5/5] Pushing %PR_BRANCH% to GitHub and opening Pull Request page...
git push -u origin "%PR_BRANCH%"
if errorlevel 1 goto :failed

echo.
echo ======================================================================
echo   [SUCCESS] Branch %PR_BRANCH% pushed to GitHub!
echo   Opening Pull Request page targeting main...
echo   Once merged on GitHub, Vercel deploys to:
echo   https://manoharportfolio-zeta.vercel.app
echo ======================================================================
start "" "https://github.com/Manohar12095/Manohar_Portfolio_New/compare/main...%PR_BRANCH%?expand=1"
echo.
pause
exit /b 0

:failed
echo.
echo [FAILED] Git operation encountered an error. Review the output above.
pause
exit /b 1
