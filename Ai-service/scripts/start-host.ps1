<#
.SYNOPSIS
  Runs the AI service for the deployed site (shared on the tailnet only) and
  keeps it running: if it stops or crashes, it is started again after 10 seconds.

.DESCRIPTION
  Started at boot by the scheduled task that install-autostart.ps1 creates (no
  one needs to log in). Can also be run by hand from the Ai-service folder:

    .\scripts\start-host.ps1

  - Listens on 127.0.0.1:8000 only. "tailscale serve" forwards
    https://<pc>.<tailnet>.ts.net to this port for devices in YOUR tailnet only
    (the Render server joins it); it is not on the public internet.
  - The API docs (/docs) are off; FASTAPI_SECRET comes from Ai-service\.env.
  - At start: turns any public Funnel off and re-applies "tailscale serve --bg
    8000" (harmless if already on).
  - Output goes to Ai-service\logs\host-<date>.log; logs older than 14 days are
    deleted. Nothing secret is written there.
  - Stop it with Ctrl+C (by hand), or: Stop-ScheduledTask -TaskName 'XPLOR AI service'
#>
param(
  # Full path to uv.exe: the scheduled task passes it, because the task may not
  # see the same PATH as your terminal.
  [string]$UvPath = '',
  [int]$Port = 8000,
  # Leave Tailscale alone (e.g. a test run on another port).
  [switch]$SkipFunnel
)

$ErrorActionPreference = 'Continue'
$serviceRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $serviceRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-HostLog([string]$message) {
  $line = '{0} [start-host] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $message
  $file = Join-Path $logDir ('host-{0}.log' -f (Get-Date -Format 'yyyy-MM-dd'))
  Add-Content -Path $file -Value $line -Encoding UTF8
  Write-Host $line
}

if (-not $UvPath) {
  $found = Get-Command uv -ErrorAction SilentlyContinue
  if ($found) { $UvPath = $found.Source }
}
if (-not $UvPath -or -not (Test-Path $UvPath)) {
  Write-HostLog 'uv not found: pass -UvPath <full path to uv.exe>'
  exit 1
}

# Old logs out.
Get-ChildItem $logDir -Filter 'host-*.log' -ErrorAction SilentlyContinue |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } |
  Remove-Item -Force -ErrorAction SilentlyContinue

# The settings that matter when the PC is reachable from the internet. They
# override Ai-service\.env (environment variables win over the file).
$env:ENABLE_DOCS = 'false'
$env:LOG_FORMAT = 'json'

# Tailscale keeps a "--bg" serve across restarts; this only makes sure. Funnel
# (public) is switched off first: the Render server reaches the PC through the
# tailnet, so nothing needs to be public.
$tailscale = Get-Command tailscale -ErrorAction SilentlyContinue
if (-not $tailscale) {
  $default = 'C:\Program Files\Tailscale\tailscale.exe'
  if (Test-Path $default) { $tailscale = Get-Item $default }
}
if ($SkipFunnel) {
  Write-HostLog 'Tailscale not touched (-SkipFunnel)'
} elseif ($tailscale) {
  $exe = if ($tailscale.Source) { $tailscale.Source } else { $tailscale.FullName }
  & $exe funnel reset 2>&1 | Out-Null
  $out = & $exe serve --bg $Port 2>&1 | Out-String
  Write-HostLog ("tailscale serve --bg {0}: {1}" -f $Port, ($out.Trim() -replace '\s+', ' '))
} else {
  Write-HostLog 'tailscale not found: serve not checked'
}

Set-Location $serviceRoot
while ($true) {
  Write-HostLog "starting the AI service on 127.0.0.1:$Port"
  $file = Join-Path $logDir ('host-{0}.log' -f (Get-Date -Format 'yyyy-MM-dd'))
  # uv's and uvicorn's own output (JSON log lines) go to the same file, as
  # UTF-8 (Windows PowerShell's ">>" would write UTF-16), shared for reading
  # so the log can be opened while the service runs.
  $stream = [System.IO.File]::Open($file, 'Append', 'Write', 'ReadWrite')
  $writer = New-Object System.IO.StreamWriter($stream, (New-Object System.Text.UTF8Encoding $false))
  $writer.AutoFlush = $true
  try {
    & $UvPath run uvicorn app.main:app --host 127.0.0.1 --port $Port 2>&1 |
      ForEach-Object { $writer.WriteLine("$_") }
    $code = $LASTEXITCODE
  } finally {
    $writer.Dispose()
  }
  Write-HostLog "the AI service stopped (exit code $code); starting again in 10 s"
  Start-Sleep -Seconds 10
}
