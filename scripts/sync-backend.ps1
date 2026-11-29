# Copies the working source of every backend service into  backend\<service>  - the self-contained tree that
# Docker builds from and that belongs in git. Sources are read from the paths in demo-agent\services.json
# (Eclipse workspace / worktree / repo), so editing in Eclipse and re-running this keeps backend\ current.
# Originals are never modified. Build output, Eclipse metadata and uploaded files are not copied.
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\sync-backend.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root 'backend'
$config = Get-Content (Join-Path $root 'demo-agent\services.json') -Raw | ConvertFrom-Json

$dockerignore = @"
target/
uploads/
.git/
.classpath
.project
.settings/
*.log
"@

New-Item -ItemType Directory -Force $backend | Out-Null
foreach ($src in ($config.services | Select-Object -ExpandProperty dir -Unique)) {
    $name = Split-Path $src -Leaf
    $dest = Join-Path $backend $name
    if (-not (Test-Path (Join-Path $src 'pom.xml'))) { throw "No pom.xml in $src" }
    if (-not ($dest.StartsWith($backend))) { throw "Refusing to write outside backend\: $dest" }
    Write-Host "== $name  <-  $src"
    robocopy $src $dest /MIR /NFL /NDL /NJH /NJS /NP /XD target .git .settings uploads node_modules .idea /XF .classpath .project *.log | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $name (exit $LASTEXITCODE)" }
    Set-Content -Path (Join-Path $dest '.dockerignore') -Value $dockerignore -Encoding ascii
}
$global:LASTEXITCODE = 0
Write-Host "`nbackend\ is in sync with the working sources." -ForegroundColor Green
