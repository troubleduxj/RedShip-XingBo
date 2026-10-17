<#
.SYNOPSIS
  Start the backend live service (serve) and the frontend vite dev server together.

.DESCRIPTION
  Usage (from the repository root, Windows PowerShell 5.1 or later):

    .\scripts\dev.ps1                                   # backend 8765 + frontend 5173, mock LLM, 60 s rounds
    .\scripts\dev.ps1 -TickSeconds 8 -Port 8775 -FrontPort 5180 -Danmaku mock
    .\scripts\dev.ps1 -Stop                             # kill the process trees of the last start

  The script checks backend\.venv and node_modules, refuses to start when either port is
  already in use (it never kills other processes), starts both processes, writes their PIDs
  to %TEMP%\redship-dev.pids, prints the stage URLs and waits. Ctrl+C (or -Stop from another
  console) runs taskkill /T /F on both process trees.

  OBS browser source (no debug=1; FPS 60):
    portrait  1080x1920  http://localhost:5173/?page=ship&layout=portrait
    landscape 1920x1080  http://localhost:5173/?page=ship&layout=landscape
  With a non-default backend port append &ws=ws://127.0.0.1:<Port>/ws/stage.
  With REDSHIP_WS_TOKEN set append &token=<token> (it is then stored in the OBS scene config).

  Security: the service binds 127.0.0.1 only; it has no full authentication and no
  encryption. Do not expose it to the internet. See backend\README.md.
#>
param(
    [ValidateSet('mock', 'openai', 'deepseek', 'custom')]
    [string]$Llm = 'mock',
    [double]$TickSeconds = 60,
    [double]$TimeScale = 1,
    [int]$Port = 8765,
    [int]$FrontPort = 5173,
    [ValidateSet('off', 'mock')]
    [string]$Danmaku = 'off',
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Python = Join-Path $Backend '.venv\Scripts\python.exe'
$PidFile = Join-Path $env:TEMP 'redship-dev.pids'
$DefaultPort = 8765
$Inv = [Globalization.CultureInfo]::InvariantCulture

function Stop-Trees {
    if (-not (Test-Path $PidFile)) {
        Write-Host 'No pid file; nothing to stop.'
        return
    }
    foreach ($line in Get-Content $PidFile) {
        $procId = $line.Trim()
        if ($procId -match '^\d+$') {
            & taskkill.exe /T /F /PID $procId 2>&1 | Out-Null
            Write-Host "Stopped process tree $procId"
        }
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
}

function Test-PortBusy([int]$P) {
    if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
        $conn = Get-NetTCPConnection -LocalPort $P -State Listen -ErrorAction SilentlyContinue
        return [bool]$conn
    }
    $hits = & netstat.exe -ano | Select-String -Pattern (":$P\s+\S+\s+LISTENING")
    return [bool]$hits
}

if ($Stop) {
    Stop-Trees
    exit 0
}

if (-not (Test-Path $Python)) {
    Write-Error "backend\.venv not found. Run: cd backend; py -3.12 -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r requirements.txt"
    exit 1
}
if (-not (Test-Path (Join-Path $Root 'node_modules'))) {
    Write-Error 'node_modules not found. Run: npm install'
    exit 1
}
foreach ($p in @($Port, $FrontPort)) {
    if (Test-PortBusy $p) {
        Write-Error "Port $p is already in use. Free it or pick another (-Port / -FrontPort)."
        exit 1
    }
}
if (Test-Path $PidFile) {
    Write-Warning "$PidFile exists from an earlier run; overwriting (use -Stop to clean up old processes)."
}

$serveArgs = @(
    '-m', 'redship_engine', 'serve',
    '--llm', $Llm,
    '--tick-seconds', $TickSeconds.ToString($Inv),
    '--time-scale', $TimeScale.ToString($Inv),
    '--port', $Port,
    '--danmaku', $Danmaku,
    '--allow-origin', "http://localhost:$FrontPort",
    '--allow-origin', "http://127.0.0.1:$FrontPort"
)
$backendProc = $null
$frontProc = $null
try {
    $backendProc = Start-Process -FilePath $Python -ArgumentList $serveArgs -WorkingDirectory $Backend `
        -NoNewWindow -PassThru
    $frontProc = Start-Process -FilePath 'npm.cmd' -ArgumentList @('run', 'dev', '--', '--port', $FrontPort, '--strictPort') `
        -WorkingDirectory $Root -NoNewWindow -PassThru
    Set-Content -Path $PidFile -Value @($backendProc.Id, $frontProc.Id) -Encoding ASCII

    $query = ''
    if ($Port -ne $DefaultPort) {
        $query = "&ws=ws://127.0.0.1:$Port/ws/stage"
    }
    Write-Host ''
    Write-Host "backend  ws://127.0.0.1:$Port/ws/stage  (pid $($backendProc.Id))"
    Write-Host "frontend http://localhost:$FrontPort/      (pid $($frontProc.Id))"
    Write-Host "portrait  1080x1920: http://localhost:$FrontPort/?page=ship&layout=portrait$query"
    Write-Host "landscape 1920x1080: http://localhost:$FrontPort/?page=ship&layout=landscape$query"
    Write-Host "debug:               http://localhost:$FrontPort/?page=ship&layout=landscape&debug=1$query"
    Write-Host 'Press Ctrl+C to stop both.'

    while (-not ($backendProc.HasExited -and $frontProc.HasExited)) {
        Start-Sleep -Seconds 1
        if ($backendProc.HasExited -or $frontProc.HasExited) {
            Write-Warning 'One of the processes exited; stopping the other.'
            break
        }
    }
}
finally {
    Stop-Trees
}
