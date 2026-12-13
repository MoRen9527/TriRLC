# trilc-wake-tunnel-keeper (W4-a, 2026-11-20, SDE; M4 extended 2026-12-12: +R 18711 for TriRLC 8711)
# chain: dev outbound `ssh -N -R 18713:127.0.0.1:8713 -R 18711:127.0.0.1:8711 sg-ecs-server`
#   -> sg sshd listens 127.0.0.1:18713 / 18711 (sshd-side auto, W2-a survey vol sec2-1)
#   -> sg-side POST 127.0.0.1:18713/internal/v1/seat-wake tunnels back to dev 8713
#   -> TOS tcos-tunnel-dev.service -L 8711:127.0.0.1:18711 (M4 TriRLC route, 2026-12-12)
# pattern family: bod-dsh-tunnel keeper (sg-trimc-tunnel lineage)
# diffs vs bod-dsh-tunnel:
#   -R reverse tunnel (no local listen port to value-probe) ->
#     probe = ssh process alive (CIM exact forward-arg match) + dev 8713 daemon alive
#     (daemon probe: no-token GET /healthz expecting 401 = auth gate alive = daemon up;
#      connection refused = daemon down; token zero-touch, D-46)
#   -N flag: pure tunnel, no remote command (W2-a form)
# sg-side true-face probe (18713 reachable from sg) = W4-b joint test via value-seat
#   group (sg zero-direct-connect rule); keeper only guarantees local side up.
$Log = "$env:LOCALAPPDATA\trilc-wake-tunnel\keeper.log"
function Log($m) { $("$($(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')) $m") | Add-Content -Path $Log }
function ProbeDaemon {
  # returns HTTP status code or $null (connection refused/timeout)
  $p = $null
  try { $p = Invoke-WebRequest -Uri 'http://127.0.0.1:8713/healthz' -TimeoutSec 5 -UseBasicParsing -MaximumRedirection 0 } catch { $p = $_.Exception.Response }
  if ($p -and $p.StatusCode) { return [int]$p.StatusCode }
  return $null
}
function TunnelSshAlive {
  # 正则收紧（2026-12-13 急修实锚：TCOS tunnel 同含 18713/18711 串→假阳判活→wake-tunnel 静默死）——host 串三重 AND
  $hit = Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match '18713:127\.0\.0\.1:8713' -and $_.CommandLine -match '18711:127\.0\.0\.1:8711' -and $_.CommandLine -match 'sg-ecs-server' }
  return ($null -ne $hit)
}
# 幂等守（TN1 2026-12-12·CTO 裁正形：schtasks 高频触发·已有实例在即跳过）
$dup = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'keeper\.ps1' }
if ($dup) { Log "instance alive (pid $($dup.ProcessId)) - exit"; exit 0 }
Log "keeper start (pid $PID)"
while ($true) {
  $sshAlive = TunnelSshAlive
  $daemonCode = ProbeDaemon
  if ($sshAlive -and ($daemonCode -eq 401 -or $daemonCode -eq 200)) {
    Log "alive (ssh=up daemon=$daemonCode)"
  } elseif (-not $sshAlive) {
    # B6-1 告警门（2026-12-13）：断隧道自动重建=ALERT 行前缀（log 守形消费面+告警一次/事件形）
    Log "ALERT tunnel down (ssh=missing daemon=$daemonCode) - respawning ssh"
    # exact-match kill: only our own forward arg, never bod-dsh-tunnel (18790/18791) or others
    Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match '18713:127\.0\.0\.1:8713' -and $_.CommandLine -match 'sg-ecs-server' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Process -WindowStyle Hidden -FilePath 'ssh' -ArgumentList '-N','-R','18713:127.0.0.1:8713','-R','18711:127.0.0.1:8711','sg-ecs-server','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','-o','ExitOnForwardFailure=yes','-o','StrictHostKeyChecking=accept-new'
    Start-Sleep -Seconds 15
  } else {
    # ssh alive but daemon down: log only (daemon lifecycle owned by TriMLC Daemon
    # schtasks + TriMLC-Watchdog, not keeper); still no respawn needed
    Log "daemon down (ssh=up daemon=$daemonCode) - watch only, respawn skipped"
    Start-Sleep -Seconds 15
  }
  Start-Sleep -Seconds 60
}
