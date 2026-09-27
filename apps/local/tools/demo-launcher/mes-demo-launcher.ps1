#Requires -Version 5.1
<#
  IKIGAI MES - one-click local demo launcher (Windows).
  Starts Docker (if needed), MySQL (if needed), and pnpm dev:local.
  Close this window to stop only what this launcher started.

  Does NOT modify the MES app, mDNS, Pi code, or client packages.
#>
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalAppDir = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$RepoRoot = (Resolve-Path (Join-Path $LocalAppDir "..\..")).Path
$StateDir = Join-Path $env:LOCALAPPDATA "MES-Digital-Paperwork"
$StatePath = Join-Path $StateDir "demo-launcher-state.json"
$MutexName = "Global\MES-Digital-Paperwork-Demo-Launcher"
$MesPort = 3000
$MesIdentifyUrl = "http://127.0.0.1:${MesPort}/api/devices/identify"

function Write-StatusLine([string]$Label, [string]$Value) {
  Write-Host ("{0,-14}{1}" -f "${Label}:", $Value)
}

function Show-Banner {
  Clear-Host
  Write-Host ""
  Write-Host "============================================"
  Write-Host "          IKIGAI MES DEMO"
  Write-Host "============================================"
  Write-Host ""
}

function Save-State([hashtable]$State) {
  if (-not (Test-Path $StateDir)) {
    New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
  }
  $State | ConvertTo-Json | Set-Content -Path $StatePath -Encoding UTF8
}

function Remove-StateFile {
  if (Test-Path $StatePath) {
    Remove-Item -Path $StatePath -Force -ErrorAction SilentlyContinue
  }
}

function Test-DockerEngineReady {
  try {
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $docker) { return $false }
    & docker info 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
  } catch {
    return $false
  }
}

function Find-DockerDesktopExe {
  $candidates = New-Object System.Collections.Generic.List[string]

  # Machine-wide installs (classic path)
  if ($env:ProgramFiles) {
    [void]$candidates.Add((Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"))
  }
  if ($env:ProgramW6432) {
    [void]$candidates.Add((Join-Path $env:ProgramW6432 "Docker\Docker\Docker Desktop.exe"))
  }
  $pf86 = ${env:ProgramFiles(x86)}
  if ($pf86) {
    [void]$candidates.Add((Join-Path $pf86 "Docker\Docker\Docker Desktop.exe"))
  }

  # Per-user install (common for current Docker Desktop on Windows)
  if ($env:LOCALAPPDATA) {
    [void]$candidates.Add((Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\Docker Desktop.exe"))
  }

  # Derive from docker CLI on PATH (...\DockerDesktop\resources\bin\docker.exe)
  $dockerCli = Get-Command docker -ErrorAction SilentlyContinue
  if ($dockerCli -and $dockerCli.Source) {
    $binDir = Split-Path -Parent $dockerCli.Source
    $resourcesDir = Split-Path -Parent $binDir
    $installRoot = Split-Path -Parent $resourcesDir
    [void]$candidates.Add((Join-Path $installRoot "Docker Desktop.exe"))
    [void]$candidates.Add((Join-Path $resourcesDir "Docker Desktop.exe"))
  }

  # Uninstall registry InstallLocation (no hardcoded username)
  $uninstallRoots = @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*"
  )
  foreach ($root in $uninstallRoots) {
    Get-ItemProperty $root -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like "Docker Desktop*" -and $_.InstallLocation } |
      ForEach-Object {
        [void]$candidates.Add((Join-Path $_.InstallLocation.TrimEnd('\') "Docker Desktop.exe"))
      }
  }

  $seen = @{}
  foreach ($c in $candidates) {
    if (-not $c) { continue }
    $key = $c.ToLowerInvariant()
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    if (Test-Path -LiteralPath $c) {
      return (Resolve-Path -LiteralPath $c).Path
    }
  }
  return $null
}

function Start-DockerDesktopIfNeeded {
  if (Test-DockerEngineReady) {
    Write-Host "Docker: READY (already running)"
    return @{ Ready = $true; StartedByLauncher = $false }
  }

  $exe = Find-DockerDesktopExe
  $dockerCli = Get-Command docker -ErrorAction SilentlyContinue
  $started = $false

  Write-Host "Starting Docker Desktop..."

  # Prefer the Docker Desktop CLI plugin when present (works with per-user installs).
  if ($dockerCli) {
    try {
      & docker desktop start 2>$null | Out-Null
      if ($LASTEXITCODE -eq 0) {
        $started = $true
      }
    } catch {
      $started = $false
    }
  }

  if (-not $started) {
    if (-not $exe) {
      throw "Docker Desktop app was not found. The docker CLI may be on PATH while Docker Desktop itself is closed or installed in a non-standard location. Install Docker Desktop (or reinstall), then try again. Expected under Program Files\Docker\Docker or %LOCALAPPDATA%\Programs\DockerDesktop."
    }
    Write-Host "  $exe"
    Start-Process -FilePath $exe | Out-Null
  }

  Write-Host "Waiting for Docker Engine..."

  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    if (Test-DockerEngineReady) {
      Write-Host "Docker: READY"
      return @{ Ready = $true; StartedByLauncher = $true }
    }
    Start-Sleep -Seconds 3
  }
  throw "Docker Desktop was started but the Docker Engine did not become ready within 120 seconds. Open Docker Desktop manually, wait until it shows Running, then try again."
}

function Test-MySqlComposeRunning {
  Push-Location $LocalAppDir
  try {
    $id = & docker compose ps -q db 2>$null
    if (-not $id) { return $false }
    $status = & docker inspect -f "{{.State.Status}}" $id 2>$null
    return $status -eq "running"
  } finally {
    Pop-Location
  }
}

function Start-MySqlIfNeeded {
  if (Test-MySqlComposeRunning) {
    return $false
  }
  Write-Host "Starting MySQL (docker compose up --wait)..."
  Push-Location $LocalAppDir
  try {
    & docker compose up -d --wait
    if ($LASTEXITCODE -ne 0) {
      throw "docker compose up failed. Is Docker running?"
    }
  } finally {
    Pop-Location
  }
  return $true
}

function Stop-MySqlIfOwned([bool]$Owned) {
  if (-not $Owned) { return }
  Write-Host "Stopping MySQL container started by this demo..."
  Push-Location $LocalAppDir
  try {
    & docker compose down
  } finally {
    Pop-Location
  }
}

function Test-MesReady {
  try {
    $resp = Invoke-WebRequest -Uri $MesIdentifyUrl -UseBasicParsing -TimeoutSec 4
    if ($resp.StatusCode -ne 200) { return $false }
    $json = $resp.Content | ConvertFrom-Json
    return $json.product -eq "ikigai-mes"
  } catch {
    return $false
  }
}

function Get-LanIPv4 {
  $detect = Join-Path $ScriptDir "detect-lan.mjs"
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { return $null }
  $ip = & $node $detect 2>$null
  if ($ip) { return $ip.Trim() }
  return $null
}

function Resolve-Pnpm {
  # Prefer pnpm.cmd: Start-MesDevServer runs under cmd.exe, which cannot execute the npm pnpm.ps1 shim.
  $candidates = @()
  $cmd = Get-Command pnpm -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) {
    $src = $cmd.Source
    if ($src -like "*.ps1") {
      $asCmd = [System.IO.Path]::ChangeExtension($src, ".cmd")
      if (Test-Path $asCmd) { $candidates += $asCmd }
    } elseif ($src -like "*.cmd" -or $src -like "*.exe" -or $src -like "*.bat") {
      $candidates += $src
    }
  }
  $npmGlobal = & npm root -g 2>$null
  if ($npmGlobal) {
    $candidates += (Join-Path $npmGlobal "..\pnpm.cmd")
  }
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { return (Resolve-Path $c).Path }
  }
  throw "pnpm was not found on PATH. Run 'npm i -g pnpm' from the project setup docs."
}

function Start-MesDevServer {
  $pnpm = Resolve-Pnpm
  $outLog = Join-Path $StateDir "mes-demo-dev.log"
  $errLog = Join-Path $StateDir "mes-demo-dev.err.log"
  if (-not (Test-Path $StateDir)) {
    New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
  }
  foreach ($p in @($outLog, $errLog)) {
    if (Test-Path $p) {
      Remove-Item -Path $p -Force -ErrorAction SilentlyContinue
    }
  }

  # cmd.exe wraps pnpm.cmd for /T shutdown. PowerShell 5.1 forbids the same path for
  # RedirectStandardOutput and RedirectStandardError - use separate files.
  $proc = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList @("/c", "`"$pnpm`" dev:local") `
    -WorkingDirectory $RepoRoot `
    -PassThru `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog
  return $proc.Id
}

function Stop-MesIfOwned([bool]$Owned, [int]$MesProcessId) {
  if (-not $Owned -or $MesProcessId -le 0) { return }
  Write-Host "Stopping MES started by this demo..."
  try {
    & taskkill /PID $MesProcessId /T /F 2>$null | Out-Null
  } catch {
    # ignore
  }
}

function Wait-MesReady([int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (Test-MesReady) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Show-ReadyScreen(
  [string]$DockerStatus,
  [string]$DbStatus,
  [string]$MesStatus,
  [string]$MdnsStatus,
  [string]$LanUrl,
  [string]$MesInstance
) {
  Show-Banner
  Write-StatusLine "Docker" $DockerStatus
  Write-StatusLine "Database" $DbStatus
  Write-StatusLine "MES" $MesStatus
  Write-StatusLine "mDNS" $MdnsStatus
  Write-Host ""
  Write-Host "LAN Address:"
  Write-Host $LanUrl
  Write-Host ""
  Write-Host "Raspberry Pi:"
  Write-Host "_ikigai-mes._tcp"
  if ($MesInstance) {
    Write-Host "MES instance: $MesInstance"
  }
  Write-Host ""
  Write-Host "--------------------------------------------"
  Write-Host ""
  Write-Host "MES Demo is running."
  Write-Host ""
  Write-Host "Use the MES in the browser."
  Write-Host ""
  Write-Host "When the demo is finished,"
  Write-Host "CLOSE THIS WINDOW to stop the demo."
  Write-Host ""
  Write-Host "============================================"
  Write-Host ""
}

# --- Single instance ---
$mutex = New-Object System.Threading.Mutex($false, $MutexName)
$gotMutex = $false
try {
  $gotMutex = $mutex.WaitOne(0, $false)
} catch {
  $gotMutex = $false
}
if (-not $gotMutex) {
  Show-Banner
  Write-Host "Another MES Demo Launcher is already open."
  Write-Host "Use that window, or close it before starting again."
  Write-Host ""
  Read-Host "Press Enter to close"
  exit 1
}

$script:dockerStarted = $false
$script:dbStarted = $false
$script:mesStarted = $false
$script:mesPid = 0
$script:shutdownDone = $false
$script:gotMutex = $gotMutex
$script:mutex = $mutex

function Invoke-DemoShutdown {
  if ($script:shutdownDone) { return }
  $script:shutdownDone = $true
  Write-Host ""
  Write-Host "Shutting down demo..."
  Stop-MesIfOwned $script:mesStarted $script:mesPid
  Stop-MySqlIfOwned $script:dbStarted
  Remove-StateFile
  if ($script:gotMutex -and $script:mutex) {
    try { $script:mutex.ReleaseMutex() | Out-Null } catch { }
  }
  try { $script:mutex.Dispose() } catch { }
}

if (-not ([System.Management.Automation.PSTypeName]"MesDemoConsoleCtrl").Type) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class MesDemoConsoleCtrl {
  public static Action OnClose;
  public static bool Callback(int ctrlType) {
    if (ctrlType == 0 || ctrlType == 2 || ctrlType == 5 || ctrlType == 6) {
      try { if (OnClose != null) OnClose(); } catch { }
    }
    return false;
  }
  public delegate bool HandlerRoutine(int dwCtrlType);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool SetConsoleCtrlHandler(HandlerRoutine handler, bool add);
}
"@
}

[MesDemoConsoleCtrl]::OnClose = {
  Invoke-DemoShutdown
}
$handler = [MesDemoConsoleCtrl+HandlerRoutine] { param([int]$t) [MesDemoConsoleCtrl]::Callback($t) }
[void][MesDemoConsoleCtrl]::SetConsoleCtrlHandler($handler, $true)

try {
  Show-Banner
  Write-Host "Starting demo environment..."
  Write-Host ""

  $dockerResult = Start-DockerDesktopIfNeeded
  $script:dockerStarted = $dockerResult.StartedByLauncher

  $script:dbStarted = Start-MySqlIfNeeded

  if (Test-MesReady) {
    Write-Host "MES is already running on port $MesPort - using existing server."
    $script:mesStarted = $false
  } else {
    Write-Host "Starting MES (pnpm dev:local)..."
    $script:mesPid = Start-MesDevServer
    $script:mesStarted = $true
    Save-State @{
      mesPid = $script:mesPid
      mesStartedByLauncher = $true
      dbStartedByLauncher = $script:dbStarted
      dockerStartedByLauncher = $script:dockerStarted
      startedAt = (Get-Date).ToString("o")
    }
    Write-Host "Waiting for MES to be ready..."
    if (-not (Wait-MesReady 120)) {
      $outHint = Join-Path $StateDir "mes-demo-dev.log"
      $errHint = Join-Path $StateDir "mes-demo-dev.err.log"
      throw "MES did not become ready. Check $outHint and $errHint"
    }
  }

  $lanIp = Get-LanIPv4
  $lanUrl = if ($lanIp) { "http://${lanIp}:${MesPort}" } else { "http://localhost:${MesPort}" }

  $mesInstance = ""
  try {
    $ident = Invoke-RestMethod -Uri $MesIdentifyUrl -TimeoutSec 5
    $mesInstance = $ident.instance
  } catch {
    $mesInstance = ""
  }

  $mdnsStatus = if ($env:MES_MDNS_DISABLE -eq "1") { "DISABLED" } else { "READY (with MES)" }

  Show-ReadyScreen `
    $(if (Test-DockerEngineReady) { "READY" } else { "NOT READY" }) `
    $(if (Test-MySqlComposeRunning) { "READY" } else { "NOT READY" }) `
    "READY" `
    $mdnsStatus `
    $lanUrl `
    $mesInstance

  Start-Process $lanUrl | Out-Null

  Write-Host "Press Enter here when you are finished (or close this window)..."
  Read-Host | Out-Null
} catch {
  Write-Host ""
  Write-Host "ERROR: $($_.Exception.Message)"
  Write-Host ""
  Write-Host "See README in tools/demo-launcher for setup (pnpm install, .env.local)."
  Read-Host "Press Enter to close"
  exit 1
} finally {
  Invoke-DemoShutdown
}
