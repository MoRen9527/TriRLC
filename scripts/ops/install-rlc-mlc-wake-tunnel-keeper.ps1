# install-rlc-mlc-wake-tunnel-keeper.ps1 (TN1 正形化产物入库·B6-1·2026-12-13 SDE)
# 用途：安装 trilc-wake-tunnel-keeper schtasks 任务（双触发+电池豁免·CTO 裁正形三件套）
# 源卷：TriMetaverse W50 20261207-dem007-ipd-gate/sde-tunnel-keeper-tn1-20261212.md (af15b5d9a)
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File <本件>
# 幂等：任务已存在=Register -Force 覆盖；keeper 实例在=keeper.ps1 幂等守自跳过
# D-29：action=wscript //B launcher.vbs（无窗形）·本脚本自身跑在用户 shell（非任务面）
# ASCII-pure note: 中文注释面按 D-09 若经 PS5.1 需 BOM——本件用 powershell 7+（pwsh）面执行

$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbs = Join-Path $dir 'rlc-mlc-wake-tunnel-keeper-launcher.vbs'

if (-not (Test-Path $vbs)) { Write-Error "launcher.vbs missing: $vbs"; exit 1 }

$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('//B "' + $vbs + '"')
$t1 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$t2 = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Days 3650)

Register-ScheduledTask -TaskName 'trilc-wake-tunnel-keeper' -Action $action -Trigger $t1,$t2 -Settings $settings -User $env:USERNAME -Force | Out-Null

Write-Output 'INSTALL_OK trilc-wake-tunnel-keeper (minute/5 + onlogon + battery-exempt)'
Write-Output 'keeper.ps1 idempotent guard: existing instance exits on next trigger (log: instance alive - exit)'
