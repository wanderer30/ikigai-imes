#Requires -Version 5.1
<#
  IKIGAI MES demo launcher - shutdown sequence.

  Dot-sourced by mes-demo-launcher.ps1 (Enter, Ctrl+C, startup error) and run on
  its own, hidden, when the launcher window is closed:

    powershell -File mes-demo-shutdown.ps1 -FromStateFile [-StateFilePath <path>] [-DryRun]

  Order: MES dev server started by the launcher -> MES compose project
  (docker compose down, volumes kept) -> Docker Desktop (docker desktop stop).

  Docker Desktop is closed when the launcher started it, or when it was already
  running and no containers outside the MES compose project are running.
  Never kills Docker processes and never stops containers outside the MES project.

  -DryRun only reads state and prints what would be done.
#>
[CmdletBinding()]
param(
  [switch]$FromStateFile,
  [switch]$DryRun,
  [string]$StateFilePath
)

$MesShutdownLocalAppDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$MesShutdownDefaultStatePath = Join-Path (Join-Path $env:LOCALAPPDATA "MES-Digital-Paperwork") "demo-launcher-state.json"
$MesShutdownMutexName = "Global\MES-Digital-Paperwork-Demo-Shutdown"
$MesShutdownLockWaitSec = 900
$MesComposeStopTimeoutSec = 30
$MesComposeWaitSec = 45
$MesDockerStopTimeoutSec = 120
$MesDockerExitWaitSec = 30
$MesDevServerExitWaitSec = 15
$MesDockerDesktopProcessNames = @("Docker Desktop", "com.docker.backend")
$MesShutdownLogPath = $null
$MesShutdownDryRun = $false
$MesShutdownInvoked = $false

# --- Logging ---

function Write-MesShutdownLog {
  param(
    [string]$Message,
    [ValidateSet("INFO", "WARN", "ERROR")][string]$Level = "INFO"
  )
  $text = if ($script:MesShutdownDryRun) { "[DRY RUN] $Message" } else { $Message }
  switch ($Level) {
    "WARN" { Write-Host $text -ForegroundColor Yellow }
    "ERROR" { Write-Host $text -ForegroundColor Red }
    default { Write-Host $text }
  }
  if ($script:MesShutdownLogPath) {
    try {
      $line = "{0} [{1}] {2}" -f (Get-Date).ToString("o"), $Level, $text
      Add-Content -LiteralPath $script:MesShutdownLogPath -Value $line -Encoding UTF8
    } catch {
      # Logging must never stop the shutdown.
    }
  }
}

# --- State file ---

function Read-MesDemoState([string]$Path) {
  if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return $null }
  try {
    $obj = Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json
  } catch {
    return $null
  }
  if (-not $obj) { return $null }
  $state = @{}
  foreach ($p in $obj.PSObject.Properties) { $state[$p.Name] = $p.Value }
  return $state
}

function Save-MesDemoState([hashtable]$State, [string]$Path) {
  $dir = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $tmp = "$Path.tmp"
  $State | ConvertTo-Json | Set-Content -LiteralPath $tmp -Encoding UTF8
  Move-Item -LiteralPath $tmp -Destination $Path -Force
}

# A newer launcher session may already own the file; never overwrite its state.
function Save-MesShutdownMarks([hashtable]$State, [string]$Path) {
  try {
    $current = Read-MesDemoState $Path
    if ($current -and $current.sessionId -and $current.sessionId -ne $State.sessionId) {
      Write-MesShutdownLog "State file now belongs to a newer launcher session; not updating it." "WARN"
      return
    }
    Save-MesDemoState -State $State -Path $Path
  } catch {
    Write-MesShutdownLog "Could not update the launcher state file: $($_.Exception.Message)" "WARN"
  }
}

function ConvertTo-MesUtcDate($Value) {
  if ($null -eq $Value -or $Value -eq "") { return $null }
  if ($Value -is [datetime]) { return $Value.ToUniversalTime() }
  try {
    return [datetime]::Parse(
      [string]$Value,
      [System.Globalization.CultureInfo]::InvariantCulture,
      [System.Globalization.DateTimeStyles]::RoundtripKind
    ).ToUniversalTime()
  } catch {
    return $null
  }
}

# --- Mutexes ---

# Returns $true when the mutex was acquired. An abandoned mutex (owner process
# died, e.g. launcher window closed mid-shutdown) counts as acquired.
function Wait-MesMutex([System.Threading.Mutex]$Mutex, [int]$TimeoutMs) {
  try {
    return $Mutex.WaitOne($TimeoutMs, $false)
  } catch {
    $e = $_.Exception
    while ($e -and -not ($e -is [System.Threading.AbandonedMutexException])) { $e = $e.InnerException }
    if ($e) { return $true }
    throw
  }
}

function Enter-MesShutdownLock([int]$WaitSeconds) {
  $mutex = New-Object System.Threading.Mutex($false, $MesShutdownMutexName)
  if (Wait-MesMutex $mutex ($WaitSeconds * 1000)) { return $mutex }
  $mutex.Dispose()
  return $null
}

function Exit-MesShutdownLock($Mutex) {
  if (-not $Mutex) { return }
  try { $Mutex.ReleaseMutex() } catch { }
  try { $Mutex.Dispose() } catch { }
}

# Called by the launcher before startup so a new session never races a
# shutdown helper that is still closing Docker from the previous session.
function Wait-MesDemoShutdownIdle([int]$WaitSeconds = 300) {
  $mutex = New-Object System.Threading.Mutex($false, $MesShutdownMutexName)
  try {
    $got = Wait-MesMutex $mutex 0
    if (-not $got) {
      Write-Host "The previous MES demo is still shutting down. Waiting for it to finish..."
      $got = Wait-MesMutex $mutex ($WaitSeconds * 1000)
    }
    if ($got) { $mutex.ReleaseMutex() }
    return $got
  } finally {
    $mutex.Dispose()
  }
}

# --- Probes (read-only) ---

function Invoke-MesDocker {
  param(
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [switch]$MergeStderr
  )
  $ErrorActionPreference = "Continue"
  $docker = Get-Command docker -ErrorAction SilentlyContinue
  if (-not $docker) { return @{ ExitCode = -1; Output = @("docker CLI not found on PATH") } }
  if ($WorkingDirectory) { Push-Location -LiteralPath $WorkingDirectory }
  try {
    if ($MergeStderr) {
      $output = @(& $docker.Source @Arguments 2>&1 | ForEach-Object { "$_" })
    } else {
      $output = @(& $docker.Source @Arguments 2>$null | ForEach-Object { "$_" })
    }
    $code = $LASTEXITCODE
  } catch {
    $output = @($_.Exception.Message)
    $code = -1
  } finally {
    if ($WorkingDirectory) { Pop-Location }
  }
  return @{ ExitCode = $code; Output = $output }
}

function Test-MesDockerEngineReady {
  return (Invoke-MesDocker -Arguments @("info")).ExitCode -eq 0
}

function Test-MesDockerDesktopProcess {
  return [bool](Get-Process -Name $MesDockerDesktopProcessNames -ErrorAction SilentlyContinue)
}

function Test-MesDockerDesktopRunning {
  return (Test-MesDockerDesktopProcess) -or (Test-MesDockerEngineReady)
}

# IDs of the MES compose project containers (docker compose in apps/local).
function Get-MesComposeContainerIds([switch]$All) {
  $arguments = @("compose", "ps", "-q")
  if ($All) { $arguments += "-a" }
  $r = Invoke-MesDocker -Arguments $arguments -WorkingDirectory $MesShutdownLocalAppDir
  if ($r.ExitCode -ne 0) { return @{ Ok = $false; Ids = @() } }
  return @{ Ok = $true; Ids = @($r.Output | Where-Object { $_ -match '^[0-9a-f]{12,64}$' }) }
}

# Running containers that are not part of the MES compose project.
function Get-MesUnrelatedContainers([string[]]$MesIds) {
  $r = Invoke-MesDocker -Arguments @("ps", "--no-trunc", "--format", "{{.ID}}|{{.Names}}")
  if ($r.ExitCode -ne 0) { return @{ Ok = $false; Names = @() } }
  $names = New-Object System.Collections.Generic.List[string]
  foreach ($line in $r.Output) {
    if ($line -notmatch '^([0-9a-f]{12,64})\|(.*)$') { continue }
    $id = $Matches[1]
    $name = $Matches[2]
    $isMes = $false
    foreach ($mesId in @($MesIds)) {
      if ($mesId -and ($id.StartsWith($mesId) -or $mesId.StartsWith($id))) { $isMes = $true; break }
    }
    if (-not $isMes) { [void]$names.Add($name) }
  }
  return @{ Ok = $true; Names = @($names) }
}

# Returns why Docker Desktop must stay open, or $null when nothing else is running.
function Get-MesDockerKeepReason {
  $mes = Get-MesComposeContainerIds -All
  if (-not $mes.Ok) {
    return "Docker Desktop was already running and the MES containers could not be identified."
  }
  $other = Get-MesUnrelatedContainers -MesIds $mes.Ids
  if (-not $other.Ok) {
    return "Docker Desktop was already running and its other containers could not be checked."
  }
  if ($other.Names.Count -gt 0) {
    return "Docker Desktop was already running and other containers are running: $($other.Names -join ', ')"
  }
  return $null
}

# Running / Gone / Mismatch (PID reused) / Unverified for the launcher-started dev server.
function Get-MesDevServerStatus([hashtable]$State) {
  $procId = [int]$State.mesPid
  if ($procId -le 0) { return @{ Status = "Gone"; ProcessId = $procId } }
  $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
  if (-not $proc) { return @{ Status = "Gone"; ProcessId = $procId } }
  $expected = ConvertTo-MesUtcDate $State.mesProcessStartTime
  try {
    $actual = $proc.StartTime.ToUniversalTime()
  } catch {
    $actual = $null
  }
  if (-not $expected -or -not $actual) { return @{ Status = "Unverified"; ProcessId = $procId } }
  if ([math]::Abs(($actual - $expected).TotalSeconds) -gt 2) {
    return @{ Status = "Mismatch"; ProcessId = $procId }
  }
  return @{ Status = "Running"; ProcessId = $procId }
}

function Wait-MesProcessExit([int]$ProcessId, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return -not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)
}

function Wait-MesComposeStopped([int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ($true) {
    $running = Get-MesComposeContainerIds
    if ($running.Ok -and $running.Ids.Count -eq 0) { return $true }
    if ((Get-Date) -ge $deadline) { return $false }
    Start-Sleep -Seconds 2
  }
}

function Wait-MesDockerDesktopClosed([int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ($true) {
    if (-not (Test-MesDockerDesktopRunning)) { return $true }
    if ((Get-Date) -ge $deadline) { return $false }
    Start-Sleep -Seconds 2
  }
}

# --- Actions (each targets only what the launcher owns) ---

function Invoke-MesTaskKillTree([int]$ProcessId) {
  $ErrorActionPreference = "Continue"
  $output = @(& taskkill.exe /PID $ProcessId /T /F 2>&1 | ForEach-Object { "$_" })
  foreach ($line in $output) { if ($line.Trim()) { Write-MesShutdownLog "  $line" } }
  return $LASTEXITCODE
}

function Invoke-MesComposeDown {
  $r = Invoke-MesDocker -Arguments @("compose", "down", "--timeout", "$MesComposeStopTimeoutSec") `
    -WorkingDirectory $MesShutdownLocalAppDir -MergeStderr
  foreach ($line in $r.Output) { if ($line.Trim()) { Write-MesShutdownLog "  $line" } }
  return $r.ExitCode
}

function Invoke-MesDockerDesktopStop {
  $r = Invoke-MesDocker -Arguments @("desktop", "stop", "--timeout", "$MesDockerStopTimeoutSec") -MergeStderr
  foreach ($line in $r.Output) { if ($line.Trim()) { Write-MesShutdownLog "  $line" } }
  return $r.ExitCode
}

# --- Shutdown steps ---

function Stop-MesOwnedDevServer([hashtable]$State, [hashtable]$Result) {
  if (-not $State.mesStartedByLauncher) {
    Write-MesShutdownLog "MES server was not started by this launcher; leaving it running."
    return
  }
  $status = Get-MesDevServerStatus $State
  $procId = $status.ProcessId
  switch ($status.Status) {
    "Gone" {
      Write-MesShutdownLog "MES server started by this launcher is already stopped."
      return
    }
    "Mismatch" {
      Write-MesShutdownLog "PID $procId now belongs to another program; not stopping it." "WARN"
      return
    }
    "Unverified" {
      Write-MesShutdownLog "Could not verify that PID $procId is the MES server; not stopping it." "WARN"
      $Result.NeedsAttention = $true
      return
    }
  }
  Write-MesShutdownLog "Stopping MES server started by this launcher (PID $procId)..."
  if ($script:MesShutdownDryRun) {
    Write-MesShutdownLog "Would run: taskkill /PID $procId /T /F"
    return
  }
  [void](Invoke-MesTaskKillTree -ProcessId $procId)
  if (Wait-MesProcessExit -ProcessId $procId -TimeoutSec $MesDevServerExitWaitSec) {
    Write-MesShutdownLog "MES server stopped."
  } else {
    Write-MesShutdownLog "MES server (PID $procId) is still running." "WARN"
    $Result.NeedsAttention = $true
  }
}

# Returns $true when the MES containers are stopped (or were left on purpose).
function Stop-MesComposeProject([bool]$StopIt) {
  if (-not $StopIt) {
    Write-MesShutdownLog "MySQL was already running before the launcher and Docker Desktop stays open; leaving MySQL running."
    return $true
  }
  $all = Get-MesComposeContainerIds -All
  if (-not $all.Ok) {
    Write-MesShutdownLog "Could not list the MES containers (docker compose ps failed)." "WARN"
    return $false
  }
  if ($all.Ids.Count -eq 0) {
    Write-MesShutdownLog "MES containers are already stopped."
    return $true
  }
  Write-MesShutdownLog "Stopping MES containers (docker compose down, data volume kept)..."
  if ($script:MesShutdownDryRun) {
    Write-MesShutdownLog "Would run in ${MesShutdownLocalAppDir}: docker compose down --timeout $MesComposeStopTimeoutSec"
    return $true
  }
  $code = Invoke-MesComposeDown
  if ($code -ne 0) {
    Write-MesShutdownLog "docker compose down failed (exit code $code)." "WARN"
    return $false
  }
  if (-not (Wait-MesComposeStopped -TimeoutSec $MesComposeWaitSec)) {
    Write-MesShutdownLog "MES containers are still running after ${MesComposeWaitSec}s." "WARN"
    return $false
  }
  Write-MesShutdownLog "MES containers stopped."
  return $true
}

function Stop-MesDockerDesktop {
  Write-MesShutdownLog "Closing Docker Desktop (docker desktop stop)..."
  if ($script:MesShutdownDryRun) {
    Write-MesShutdownLog "Would run: docker desktop stop --timeout $MesDockerStopTimeoutSec"
    return $true
  }
  $code = Invoke-MesDockerDesktopStop
  if ($code -ne 0) {
    Write-MesShutdownLog "Docker Desktop could not be closed automatically (docker desktop stop exit code $code). Quit Docker Desktop from the system tray." "WARN"
    return $false
  }
  if (Wait-MesDockerDesktopClosed -TimeoutSec $MesDockerExitWaitSec) {
    Write-MesShutdownLog "Docker Desktop closed."
    return $true
  }
  Write-MesShutdownLog "Docker Desktop is still shutting down after ${MesDockerExitWaitSec}s; it should finish on its own." "WARN"
  return $false
}

function Stop-MesDockerEnvironment([hashtable]$State, [hashtable]$Result) {
  $engineReady = Test-MesDockerEngineReady
  if (-not $engineReady -and -not (Test-MesDockerDesktopProcess)) {
    Write-MesShutdownLog "Docker Desktop is already closed."
    $Result.Docker = "already-closed"
    return
  }

  $startedByLauncher = [bool]$State.dockerStartedByLauncher
  $closeDocker = $startedByLauncher
  $keepReason = $null

  if (-not $engineReady) {
    Write-MesShutdownLog "Docker Engine is not responding, so the MES containers cannot be stopped first." "WARN"
    if (-not $startedByLauncher) {
      $keepReason = "Docker Desktop was already running before the launcher and its containers cannot be checked."
    }
  } else {
    if ($startedByLauncher) {
      $mes = Get-MesComposeContainerIds -All
      $other = Get-MesUnrelatedContainers -MesIds $mes.Ids
      if ($other.Names.Count -gt 0) {
        Write-MesShutdownLog "Docker Desktop was started by this launcher; closing it also stops: $($other.Names -join ', ')" "WARN"
      }
    } else {
      $keepReason = Get-MesDockerKeepReason
      $closeDocker = -not $keepReason
    }

    $mesStopped = Stop-MesComposeProject -StopIt ($closeDocker -or [bool]$State.dbStartedByLauncher)
    if ($closeDocker -and -not $mesStopped) {
      $closeDocker = $false
      $keepReason = "the MES containers did not stop cleanly."
    }
    # Re-check right before closing: something may have started meanwhile.
    if ($closeDocker -and -not $startedByLauncher -and -not $script:MesShutdownDryRun) {
      $keepReason = Get-MesDockerKeepReason
      $closeDocker = -not $keepReason
    }
  }

  if ($closeDocker) {
    if (Stop-MesDockerDesktop) {
      $Result.Docker = "closed"
    } else {
      $Result.Docker = "close-failed"
      $Result.NeedsAttention = $true
    }
  } else {
    $Result.Docker = "left-running"
    $Result.NeedsAttention = $true
    Write-MesShutdownLog "Docker Desktop left running: $keepReason" "WARN"
  }
}

# --- Entry ---

<#
  Idempotent: once per process, one shutdown at a time across processes
  (named mutex), and skipped when the state file says this session already
  finished shutting down. Returns @{ NeedsAttention; Docker } or $null when
  this process already ran it.
#>
function Invoke-MesDemoShutdown {
  param(
    [hashtable]$State,
    [string]$StateFilePath,
    [switch]$DryRun
  )
  if (-not $StateFilePath) { $StateFilePath = $MesShutdownDefaultStatePath }
  if (-not $DryRun) {
    if ($script:MesShutdownInvoked) { return $null }
    $script:MesShutdownInvoked = $true
  }
  $script:MesShutdownDryRun = [bool]$DryRun
  $script:MesShutdownLogPath = $null
  try {
    $logDir = Split-Path -Parent $StateFilePath
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    $script:MesShutdownLogPath = Join-Path $logDir "demo-shutdown.log"
  } catch {
    $script:MesShutdownLogPath = $null
  }

  $result = @{ NeedsAttention = $false; Docker = "unchanged"; DryRun = [bool]$DryRun }
  $lock = $null
  if (-not $DryRun) {
    $lock = Enter-MesShutdownLock -WaitSeconds $MesShutdownLockWaitSec
    if (-not $lock) {
      Write-MesShutdownLog "Another MES demo shutdown is still running; leaving it to finish." "WARN"
      $result.NeedsAttention = $true
      return $result
    }
  }
  try {
    $saved = Read-MesDemoState $StateFilePath
    if (-not $State) { $State = $saved }
    if (-not $State) {
      Write-MesShutdownLog "No launcher state found at $StateFilePath; nothing to shut down."
      return $result
    }
    if ($saved -and $saved.sessionId -eq $State.sessionId -and $saved.shutdownCompletedAt) {
      Write-MesShutdownLog "This demo session already finished shutting down at $($saved.shutdownCompletedAt)."
      $result.Docker = "already-done"
      return $result
    }

    Write-MesShutdownLog "Shutting down MES demo (session $($State.sessionId))..."
    if (-not $DryRun) {
      $State.shutdownStartedAt = (Get-Date).ToString("o")
      Save-MesShutdownMarks -State $State -Path $StateFilePath
    }

    Stop-MesOwnedDevServer -State $State -Result $result
    Stop-MesDockerEnvironment -State $State -Result $result

    if (-not $DryRun) {
      $State.shutdownCompletedAt = (Get-Date).ToString("o")
      $State.shutdownResult = $result.Docker
      Save-MesShutdownMarks -State $State -Path $StateFilePath
    }
    Write-MesShutdownLog "MES demo shutdown finished."
    return $result
  } finally {
    Exit-MesShutdownLock $lock
  }
}

if ($FromStateFile -or $DryRun) {
  $ErrorActionPreference = "Stop"
  $exitCode = 0
  try {
    $shutdownResult = Invoke-MesDemoShutdown -StateFilePath $StateFilePath -DryRun:$DryRun
    if ($shutdownResult -and $shutdownResult.NeedsAttention) { $exitCode = 2 }
  } catch {
    Write-MesShutdownLog "Shutdown failed: $($_.Exception.Message)" "ERROR"
    $exitCode = 1
  }
  exit $exitCode
}
