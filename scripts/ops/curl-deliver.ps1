# curl-deliver.ps1 - deliver a message to the local TriRLC daemon (8711) agent.
# Source of truth: TriRLC repo scripts/ops/curl-deliver.ps1 (CTO fix-2, 2026-12-23;
# original from new-machine D:\TriRLC, returned by BOD, minimal-diff finalized).
# Encoding note: body is sent as UTF-8 bytes. On Windows PowerShell 5.1 a raw
# string body is encoded with the system ANSI code page (CP936 on zh-CN hosts),
# which mojibakes non-ASCII text in transit. Byte form + charset=utf-8 keeps the
# daemon's Buffer.toString('utf-8') parse exact.
# D-46 guard: token is read from the daemon env file into a variable - never
# printed, never inlined.
$t = (Get-Content 'C:\Users\Administrator\AppData\Local\trirlc\daemon\trirlc-daemon.env' | Where-Object { $_ -like 'TRILC_INTERNAL_TOKEN=*' }) -replace 'TRILC_INTERNAL_TOKEN=', ''
$b = '{"message":"ping","timeoutMs":120000}'
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes($b)
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8711/internal/v1/agents/r-cos/message' -Method Post -ContentType 'application/json; charset=utf-8' -Headers @{ 'X-Internal-Token' = $t } -Body $bytes -TimeoutSec 130 -UseBasicParsing
  Write-Output ('HTTP=' + $r.StatusCode)
  Write-Output $r.Content.Substring(0, [Math]::Min(400, $r.Content.Length))
} catch {
  Write-Output ('HTTP-ERR=' + $_.Exception.Response.StatusCode.value__)
  $resp = $_.Exception.Response
  if ($resp) {
    $sr = New-Object System.IO.StreamReader($resp.GetResponseStream())
    $body = $sr.ReadToEnd()
    Write-Output ('BODY-LEN=' + $body.Length)
    Write-Output $body
  }
}
