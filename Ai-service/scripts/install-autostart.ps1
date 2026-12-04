<#
.SYNOPSIS
  Makes the AI service start by itself whenever this PC starts (after a power
  cut, a Windows Update restart...), with no one logged in.

.DESCRIPTION
  Run ONCE, in PowerShell opened as Administrator, from the Ai-service folder:

    .\scripts\install-autostart.ps1            # create the task and start it now
    .\scripts\install-autostart.ps1 -Remove    # delete the task (and stop it)

  It creates the scheduled task "XPLOR AI service", which runs
  scripts\start-host.ps1 at startup as your Windows user, "whether you are
  logged on or not", without storing your password (S4U: the task may use
  this PC and the internet, not your network drives). start-host.ps1 restarts
  the service itself when it stops; the task is also restarted if it ends.

  Also needed once, outside this script (docs/guides/deploy-render.md section 1b):
  - Tailscale's "Run unattended" (tray icon -> Settings/Preferences), so the
    tailnet and Funnel stay up with no one logged in;
  - in the BIOS/UEFI: "Restore on AC Power Loss" = Power On, so the PC starts
    when the power comes back.
#>
param(
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$taskName = 'XPLOR AI service'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal $identity).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host 'Run this in PowerShell opened as Administrator (right-click -> Run as administrator).' -ForegroundColor Yellow
  exit 1
}

$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($Remove) {
  if ($existing) {
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host "Removed the task '$taskName'. The AI service no longer starts at boot."
  } else {
    Write-Host "There is no task '$taskName'."
  }
  exit 0
}

$serviceRoot = Split-Path -Parent $PSScriptRoot
$startScript = Join-Path $PSScriptRoot 'start-host.ps1'
$uv = Get-Command uv -ErrorAction SilentlyContinue
if (-not $uv) { throw 'uv not found on PATH: install it (winget install astral-sh.uv) and open a new window.' }
if (-not (Test-Path (Join-Path $serviceRoot '.env'))) { throw 'Ai-service\.env is missing (FASTAPI_SECRET).' }
if (-not (Test-Path (Join-Path $serviceRoot 'Model\best.pt'))) { throw 'Ai-service\Model\best.pt is missing.' }

$arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -UvPath "{1}"' -f $startScript, $uv.Source
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $serviceRoot
# A short delay after boot lets the network and the Tailscale service come up.
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT30S'
$user = "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew

if ($existing) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
}
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Description 'XPLOR: runs the AI service (scripts\start-host.ps1) at startup for the deployed site.' | Out-Null

Start-ScheduledTask -TaskName $taskName
Write-Host "Created and started the task '$taskName' (runs at every startup, as $user)."
Write-Host 'In ~30-60 s, http://127.0.0.1:8000/health should answer. Log: Ai-service\logs\host-<date>.log'
Write-Host "Don't also run 'uv run uvicorn ...' by hand: port 8000 would be taken."
