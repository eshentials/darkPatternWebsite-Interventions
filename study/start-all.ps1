# Windows version of start-all.sh (Gazepoint Control runs on Windows).
# Builds the three study sites, serves the builds, and starts the session runner,
# each in its own window.
#   powershell -ExecutionPolicy Bypass -File study\start-all.ps1
#
# Run it fresh before EVERY session: close the four windows from the previous
# session first. The shops are served from a build ("vite preview"), which never
# reloads open pages when code changes (audit B7: "npm run dev" hot-reloaded the
# pages while P001 was running).
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$parent = Split-Path -Parent $repo
$sites = @("$parent\c2-darkpatterns", $repo, "$parent\c3-nodarkpatterns")

foreach ($dir in $sites) {
  Write-Host "Building $dir ..."
  Push-Location $dir
  npm run build
  if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Build failed in $dir" }
  Pop-Location
}

foreach ($dir in $sites) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$dir'; npx vite preview"
}
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$repo'; node study\session-runner\server.mjs"

Write-Host "Session runner: http://localhost:5180 (close the four windows to stop)"
