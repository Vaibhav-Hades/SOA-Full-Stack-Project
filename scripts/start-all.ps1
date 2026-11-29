# Starts every backend service through the Demo Control Agent (which must already be running).
# Order: Eureka first (others register with it), then the services, then the API Gateway.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agent = 'http://127.0.0.1:7070'
$tokenFile = Join-Path $root 'demo-agent\.agent-token'
if (-not (Test-Path $tokenFile)) { throw 'Agent token not found. Start the agent first:  cd demo-agent; npm start' }
$H = @{ 'X-Demo-Token' = (Get-Content $tokenFile -Raw).Trim() }

function Get-States { (Invoke-RestMethod "$agent/status" -Headers $H).services }
function Start-Svc([string]$id) {
    $s = Get-States | Where-Object id -eq $id
    if ($s.state -ne 'STOPPED') { Write-Host ("{0,-11} already {1}" -f $id, $s.state); return }
    $r = Invoke-RestMethod "$agent/services/$id/start" -Method Post -Headers $H -ContentType 'application/json' -Body '{}'
    Write-Host ("{0,-11} {1}" -f $id, $r.message)
}
function Wait-Running([string[]]$ids, [int]$timeoutSec = 150) {
    $deadline = (Get-Date).AddSeconds($timeoutSec)
    do {
        Start-Sleep -Seconds 3
        $pending = Get-States | Where-Object { $ids -contains $_.id -and $_.state -ne 'RUNNING' }
    } while ($pending -and (Get-Date) -lt $deadline)
    if ($pending) { Write-Host "Not RUNNING yet: $($pending.id -join ', ')" -ForegroundColor Yellow } else { Write-Host "RUNNING: $($ids -join ', ')" -ForegroundColor Green }
}

Invoke-RestMethod "$agent/health" | Out-Null
Start-Svc 'eureka'; Wait-Running @('eureka') 90
$svcs = 'auth', 'restaurant', 'order-8092', 'order-8093', 'payment'
$svcs | ForEach-Object { Start-Svc $_ }
Start-Svc 'gateway'
Wait-Running ($svcs + 'gateway')
Write-Host "`nEureka registrations can take ~30 s more to appear. Dashboard: http://localhost:5173/admin/demo"
