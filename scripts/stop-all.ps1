# Stops every running backend service through the Demo Control Agent (ownership-verified stops).
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\stop-all.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agent = 'http://127.0.0.1:7070'
$H = @{ 'X-Demo-Token' = (Get-Content (Join-Path $root 'demo-agent\.agent-token') -Raw).Trim() }

$order = 'gateway', 'payment', 'order-8093', 'order-8092', 'restaurant', 'auth', 'eureka'
$states = (Invoke-RestMethod "$agent/status" -Headers $H).services
foreach ($id in $order) {
    $s = $states | Where-Object id -eq $id
    if ($s.state -eq 'STOPPED') { Write-Host ("{0,-11} already stopped" -f $id); continue }
    try {
        $r = Invoke-RestMethod "$agent/services/$id/stop" -Method Post -Headers $H -ContentType 'application/json' -Body '{"confirm":true}'
        Write-Host ("{0,-11} {1}" -f $id, $r.message) -ForegroundColor Green
    } catch {
        Write-Host ("{0,-11} FAILED: {1}" -f $id, $_.ErrorDetails.Message) -ForegroundColor Red
    }
}
