@echo off
setlocal
cd /d "%~dp0"
node --test tests/simulation.test.cjs tests/health-time.test.cjs tests/purchase.test.cjs tests/milestone-gm.test.cjs tests/noticeboard.test.cjs tests/feedback.test.cjs tests/facility-color.test.cjs tests/region-rules.test.cjs tests/tutorial.test.cjs tests/discovery.test.cjs tests/honor-feedback.test.cjs tests/navigation.test.cjs tests/shop-recommendation.test.cjs
if errorlevel 1 goto failed
node tools/build.mjs
if errorlevel 1 goto failed
echo.
echo Build complete. Open demo.html, or share the single HTML file in release.
pause
exit /b 0
:failed
echo.
echo Build failed. Check the output above.
pause
exit /b 1
