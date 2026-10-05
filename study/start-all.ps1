# Windows version of start-all.sh (Gazepoint Control runs on Windows).
# Starts the three study sites and the session runner in separate windows.
#   powershell -ExecutionPolicy Bypass -File study\start-all.ps1
$repo = Split-Path -Parent $PSScriptRoot
$parent = Split-Path -Parent $repo

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$parent\c2-darkpatterns'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$repo'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$parent\c3-nodarkpatterns'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$repo'; node study\session-runner\server.mjs"

Write-Host "Session runner: http://localhost:5180 (close the four windows to stop)"
