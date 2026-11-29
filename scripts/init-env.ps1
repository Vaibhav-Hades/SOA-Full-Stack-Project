# Creates .env from .env.example with freshly generated random secrets (cryptographically secure).
# Does nothing if .env already exists, so it can never overwrite real secrets.
#
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\init-env.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) { Write-Host ".env already exists - left untouched."; return }

function New-Secret([int]$bytes) {
    $b = New-Object byte[] $bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($b); $rng.Dispose()
    [Convert]::ToBase64String($b)          # 42 bytes -> 56 characters (JWT secret must be 48-63)
}

$text = Get-Content (Join-Path $root '.env.example') -Raw
$text = $text -replace '(?m)^POSTGRES_PASSWORD=.*$', "POSTGRES_PASSWORD=$(New-Secret 24)"
$text = $text -replace '(?m)^JWT_SECRET=.*$', "JWT_SECRET=$(New-Secret 42)"
Set-Content -Path $envFile -Value $text -Encoding ascii
Write-Host "Created .env with random POSTGRES_PASSWORD and JWT_SECRET." -ForegroundColor Green
Write-Host "Keep it private. Next: docker compose up -d --build"
