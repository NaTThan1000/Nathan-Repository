@echo off
setlocal
cd /d "%~dp0"
node --test tests/simulation.test.cjs
if errorlevel 1 goto failed
node tools/build.mjs
if errorlevel 1 goto failed
echo.
echo Build complete. Open demo.html to play offline.
pause
exit /b 0
:failed
echo.
echo Build failed. Check the output above.
pause
exit /b 1
