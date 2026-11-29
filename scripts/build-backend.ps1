# Builds an executable jar for every service listed in demo-agent/services.json.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\build-backend.ps1 [-Only auth,restaurant]
param([string[]]$Only)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$config = Get-Content (Join-Path $root 'demo-agent\services.json') -Raw | ConvertFrom-Json

$dirs = $config.services | Where-Object { -not $Only -or $Only -contains $_.id } |
    Select-Object -ExpandProperty dir -Unique

$failed = @()
foreach ($dir in $dirs) {
    Write-Host "`n=== Building $dir" -ForegroundColor Cyan
    Push-Location $dir
    try {
        & .\mvnw.cmd -q -DskipTests package
        if ($LASTEXITCODE -ne 0) { $failed += $dir; Write-Host "FAILED: $dir" -ForegroundColor Red }
        else { Write-Host "OK: $dir" -ForegroundColor Green }
    } finally { Pop-Location }
}
if ($failed.Count) { Write-Host "`nBuild failures:`n$($failed -join "`n")" -ForegroundColor Red; exit 1 }
Write-Host "`nAll services built." -ForegroundColor Green
