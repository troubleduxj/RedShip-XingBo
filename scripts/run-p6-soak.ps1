#requires -Version 5.1
<#
.SYNOPSIS
  P6 一键浸泡：安装临时 Playwright、跑 scripts/p6-soak.mjs、产出 soak-report.md
.EXAMPLE
  .\scripts\run-p6-soak.ps1 -Minutes 5
  .\scripts\run-p6-soak.ps1 -Minutes 65 -RestartAt 30 -Background
  .\scripts\run-p6-soak.ps1 -Stop
#>
param(
  [int]$Minutes = 65,
  [int]$RestartAt = 30,
  [int]$FrontPort = 5180,
  [int]$BackPort = 8775,
  [switch]$Background,
  [switch]$Stop,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $Repo 'package.json'))) {
  $Repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
}
$V = Join-Path $env:TEMP 'redship-p6-soak'
$SoakJs = Join-Path $Repo 'scripts\p6-soak.mjs'

function Stop-Soak {
  Write-Host 'Stopping soak / redship ports...'
  $pidFile = Join-Path $V 'pids.txt'
  if (Test-Path $pidFile) {
    Get-Content $pidFile | ForEach-Object {
      if ($_ -match '^\d+$') { & taskkill /T /F /PID $_ 2>$null | Out-Null }
    }
  }
  foreach ($port in @($BackPort, $FrontPort, 8775, 5180)) {
    Get-NetTCPConnection -LocalPort $port -State Listen -EA SilentlyContinue | ForEach-Object {
      & taskkill /T /F /PID $_.OwningProcess 2>$null | Out-Null
    }
  }
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -EA SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -match 'p6-soak' } |
    ForEach-Object { & taskkill /T /F /PID $_.ProcessId 2>$null | Out-Null }
  $devStop = Join-Path $Repo 'scripts\dev.ps1'
  if (Test-Path $devStop) { & $devStop -Stop 2>$null }
  Write-Host 'Stop done.'
}

if ($Stop) { Stop-Soak; return }

New-Item -ItemType Directory -Force $V | Out-Null
Set-Location $V

if (-not $SkipInstall) {
  if (-not (Test-Path (Join-Path $V 'package.json'))) { npm init -y | Out-Null }
  if (-not (Test-Path (Join-Path $V 'node_modules\playwright'))) {
    Write-Host 'Installing playwright@1.55.0 into TEMP (not project)...'
    $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = '1'
    npm install playwright@1.55.0 --save-exact
    npx playwright install chromium 2>$null
  }
}

$busy5173 = Get-NetTCPConnection -LocalPort 5173 -State Listen -EA SilentlyContinue
if ($busy5173) {
  Write-Host ("NOTE: 5173 is in use (PID {0}); soak uses {1} — will not touch 5173." -f $busy5173.OwningProcess, $FrontPort)
}

$argList = @(
  $SoakJs,
  '--minutes', "$Minutes",
  '--restartAt', "$RestartAt",
  '--workdir', $V,
  '--repo', $Repo,
  '--frontPort', "$FrontPort",
  '--backPort', "$BackPort"
)

Write-Host ("Soak: minutes={0} restartAt={1} front={2} back={3}" -f $Minutes, $RestartAt, $FrontPort, $BackPort)
Write-Host ("Workdir: {0}" -f $V)
Write-Host ("Report: {0}\.agents\tasks\p6-prelive-polish\soak-report.md" -f $Repo)

if ($Background) {
  $p = Start-Process -FilePath 'node' -ArgumentList $argList -WorkingDirectory $V `
    -RedirectStandardOutput (Join-Path $V 'soak.out') `
    -RedirectStandardError (Join-Path $V 'soak.errlog') `
    -PassThru -WindowStyle Hidden
  Set-Content -Path (Join-Path $V 'pids.txt') -Value $p.Id
  Write-Host ("Background PID={0}" -f $p.Id)
  Write-Host ("Tail: Get-Content '{0}\soak.out' -Wait -Tail 30" -f $V)
  Write-Host ("ETA wall-clock ~ {0} minutes" -f ($Minutes + 5))
} else {
  & node @argList
  if ($LASTEXITCODE -ne 0) { throw ("soak exited {0}" -f $LASTEXITCODE) }
  Write-Host 'Foreground soak finished.'
}
