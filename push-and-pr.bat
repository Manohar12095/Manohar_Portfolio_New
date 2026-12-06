@echo off
cd /d "%~dp0"
echo =======================================================
echo Pushing Manohar Portfolio V2.0 to GitHub and Opening PR...
echo =======================================================

echo.
echo 1. Pushing release/v2.0 branch (latest V2.0 changes)...
git push origin release/v2.0:release/v2.0 --force
echo.

echo 2. Pushing release tags (v2.0.0)...
git push origin --tags
echo.

echo =======================================================
echo [SUCCESS] Pull Request (V2.0) is ready on GitHub!
echo Opening Pull Request comparison in your browser...
echo =======================================================
start https://github.com/Manohar12095/Manohar_Portfolio_New/compare/main...release/v2.0?expand=1
echo.
pause
