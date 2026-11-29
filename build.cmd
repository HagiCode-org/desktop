@ECHO OFF
REM Prefer PowerShell 7 (pwsh). Windows PowerShell 5.1 blocks local scripts under its default
REM execution policy, so only that fallback passes -ExecutionPolicy Bypass.
where pwsh >nul 2>nul
IF ERRORLEVEL 1 GOTO legacy
pwsh -NoLogo -NoProfile -File "%~dp0build.ps1" %*
EXIT /B %ERRORLEVEL%
:legacy
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
EXIT /B %ERRORLEVEL%
