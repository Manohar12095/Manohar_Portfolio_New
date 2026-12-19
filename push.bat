@echo off
setlocal EnableExtensions
title Deploy to GitHub, Pull Request ^& Main - Manohar Portfolio
cd /d "%~dp0"

echo.
echo ======================================================================
echo   MANOHAR PORTFOLIO - GITHUB PR, MAIN SYNC ^& VERCEL DEPLOY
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
echo Active local branch: %CURRENT_BRANCH%
echo Fetching latest GitHub status...
git fetch origin --prune >nul 2>&1

echo.
echo [1/6] Checking changed files:
git status -s
echo.

choice /c 123 /n /m "Choose deploy mode: [1] Create PR ^& Sync to main  [2] Direct Commit ^& Push to main  [3] Cancel: "
set "MODE=%ERRORLEVEL%"
if "%MODE%"=="3" exit /b 0

echo.
choice /c YN /n /m "Run production build test (npm run build) before deploying? [Y/N]: "
if "%ERRORLEVEL%"=="1" (
    echo.
    echo [2/6] Running Vite production build check...
    call npm run build
    if errorlevel 1 (
        echo.
        echo [ABORTED] Build failed. Fix errors before deploying to GitHub/Vercel.
        pause
        exit /b 1
    )
) else (
    echo [2/6] Skipping build check.
)

echo.
set "MSG="
set /p MSG="Enter commit message (Press ENTER for default): "
if "%MSG%"=="" set "MSG=chore: update portfolio and deploy to production"
set "MSG=%MSG:"=%"

if "%MODE%"=="2" goto :direct_main_flow

:pr_and_main_flow
echo.
set "PR_BRANCH="
for /f %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do set "STAMP=%%T"
set /p PR_BRANCH="Enter PR branch name (ENTER = release/deploy-%STAMP%): "
if "%PR_BRANCH%"=="" set "PR_BRANCH=release/deploy-%STAMP%"

echo [3/6] Creating/switching to PR branch %PR_BRANCH%...
git show-ref --verify --quiet "refs/heads/%PR_BRANCH%"
if %ERRORLEVEL% equ 0 (
    git checkout "%PR_BRANCH%"
) else (
    git checkout -b "%PR_BRANCH%"
)
if errorlevel 1 goto :failed

echo [4/6] Staging and committing changes on %PR_BRANCH%...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
    if errorlevel 1 goto :failed
) else (
    echo No uncommitted changes found; pushing existing commits on %PR_BRANCH%.
)

echo.
echo [5/6] Pushing %PR_BRANCH% to GitHub and opening Pull Request...
git push -u origin "%PR_BRANCH%"
if errorlevel 1 goto :failed

where gh >nul 2>&1
if %ERRORLEVEL% equ 0 (
    echo GitHub CLI detected! Creating Pull Request automatically...
    gh pr create --base main --head "%PR_BRANCH%" --title "%MSG%" --body "Automated deployment PR from push.bat"
    if %ERRORLEVEL% equ 0 (
        choice /c YN /n /m "Merge Pull Request into main on GitHub right now? [Y/N]: "
        if "%ERRORLEVEL%"=="1" (
            gh pr merge "%PR_BRANCH%" --merge --delete-branch=false
        )
    )
) else (
    start "" "https://github.com/Manohar12095/Manohar_Portfolio_New/compare/main...%PR_BRANCH%?expand=1"
    echo.
    echo   Opened Pull Request page in your browser:
    echo   https://github.com/Manohar12095/Manohar_Portfolio_New/compare/main...%PR_BRANCH%?expand=1
    echo   Click "Create pull request" -^> "Merge pull request" on GitHub.
    echo.
    choice /c MS /n /m "Press [M] after merging PR on GitHub (or [S] to merge & push directly to main now): "
    if errorlevel 2 goto :local_merge_to_main
)

:sync_main_after_pr
echo.
echo [6/6] Switching back to main and syncing from origin/main...
git checkout main
if errorlevel 1 goto :failed
git pull --rebase origin main
if errorlevel 1 goto :failed
goto :deploy_success

:local_merge_to_main
echo.
echo [6/6] Merging %PR_BRANCH% into main and pushing main to GitHub...
git checkout main
if errorlevel 1 goto :failed
git pull --rebase origin main
if errorlevel 1 goto :failed
git merge "%PR_BRANCH%" --no-edit -m "Merge branch '%PR_BRANCH%' into main"
if errorlevel 1 goto :failed
git push origin main
if errorlevel 1 goto :failed
goto :deploy_success

:direct_main_flow
echo.
echo [3/6] Staging and committing work...
if /i not "%CURRENT_BRANCH%"=="main" (
    git checkout main
    if errorlevel 1 goto :failed
)
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "%MSG%"
    if errorlevel 1 goto :failed
) else (
    echo Nothing new to commit on main.
)

echo.
echo [4/6] Syncing any remote GitHub changes on main (rebase)...
git pull --rebase origin main
if errorlevel 1 goto :failed

echo.
echo [5/6] Pushing main branch to GitHub (origin main)...
git push origin main
if errorlevel 1 goto :failed

echo [6/6] Verified clean sync on main.

:deploy_success
echo.
echo ======================================================================
echo   [SUCCESS] GitHub PR / main updated cleanly!
echo   Vercel is automatically deploying your live site:
echo   https://manoharportfolio-zeta.vercel.app
echo ======================================================================
echo.
pause
exit /b 0

:failed
echo.
echo [FAILED] Git operation encountered an error. Review the details above.
pause
exit /b 1
