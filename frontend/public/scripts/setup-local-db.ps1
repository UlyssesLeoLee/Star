# Star Local Database Setup & Repair Script (PowerShell 5.1 & 7+ compatible, ASCII)
# Ensures Docker Desktop, PostgreSQL container (star-local-postgres), and all db/migrations/*.sql are deployed.
param(
    [string]$InstallRoot = '',
    [int]$DockerTimeoutSec = 90,
    [int]$PgTimeoutSec = 45
)

$ErrorActionPreference = 'Stop'

function Resolve-InstallRoot {
    param([string]$Explicit)
    if (-not [string]::IsNullOrWhiteSpace($Explicit)) { return $Explicit.Trim().TrimEnd('\', '/') }
    foreach ($candidate in @('F:\StarBackend', 'D:\StarBackend', 'E:\StarBackend', 'C:\StarBackend')) {
        if (Test-Path -LiteralPath (Join-Path $candidate 'postgres\docker-compose.yml')) {
            return $candidate
        }
    }
    if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'postgres\docker-compose.yml')) {
        return $PSScriptRoot
    }
    return 'D:\StarBackend'
}

$Root = Resolve-InstallRoot -Explicit $InstallRoot
$PgRoot = Join-Path $Root 'postgres'
$ComposeFile = Join-Path $PgRoot 'docker-compose.yml'
$CredFile = Join-Path $PgRoot 'credentials.env'

Write-Host ''
Write-Host '==== Star Local Database Setup & Repair ====' -ForegroundColor Cyan
Write-Host "InstallRoot : $Root"
Write-Host ''

# 1. If postgres compose file is missing, delegate to the full installer (creates DB + tables + keys)
if (-not (Test-Path -LiteralPath $ComposeFile)) {
    Write-Host '[1/4] Local PostgreSQL compose file not found. Launching full local backend installer...' -ForegroundColor Yellow
    $drive = ($Root.Substring(0, 1)).ToUpper()
    if ($drive -notmatch '^[A-Z]$') { $drive = 'D' }
    $env:STAR_INSTALL_DRIVE = $drive
    Invoke-RestMethod -Uri 'https://star-ca.vercel.app/scripts/install-local-backend.ps1' | Invoke-Expression
    exit $LASTEXITCODE
}

# 2. Check Docker CLI & start Docker Desktop if needed
$DockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if (-not $DockerCmd) {
    Write-Host 'ERROR: Docker CLI not found. Install Docker Desktop first: https://www.docker.com/products/docker-desktop/' -ForegroundColor Red
    exit 1
}
$DockerExe = $DockerCmd.Source

$PrevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $DockerExe info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host '[1/4] Starting Docker Desktop engine...' -ForegroundColor Yellow
    $ddExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (Test-Path -LiteralPath $ddExe) {
        Start-Process -FilePath $ddExe -ErrorAction SilentlyContinue | Out-Null
    } else {
        Start-Process -FilePath $DockerExe -ArgumentList @('desktop', 'start') -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null
    }
    $deadline = (Get-Date).AddSeconds($DockerTimeoutSec)
    $ready = $false
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        & $DockerExe info *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    }
    if (-not $ready) {
        $ErrorActionPreference = $PrevEap
        Write-Host "ERROR: Docker engine did not become ready within ${DockerTimeoutSec}s. Open Docker Desktop manually and re-run." -ForegroundColor Red
        exit 1
    }
}
$ErrorActionPreference = $PrevEap
Write-Host '[1/4] Docker engine is ready.' -ForegroundColor Green

# 3. Read container metadata (validated identifiers only)
$pgContainer = 'star-local-postgres'
$pgUser = 'star'
$pgDb = 'star'
if (Test-Path -LiteralPath $CredFile) {
    foreach ($line in Get-Content -LiteralPath $CredFile -ErrorAction SilentlyContinue) {
        if ($line -match '^\s*CONTAINER_NAME=(.+)$') { $pgContainer = $Matches[1].Trim() }
        elseif ($line -match '^\s*POSTGRES_USER=(.+)$') { $pgUser = $Matches[1].Trim() }
        elseif ($line -match '^\s*POSTGRES_DB=(.+)$') { $pgDb = $Matches[1].Trim() }
    }
}
if ($pgContainer -notmatch '^[A-Za-z0-9_.-]+$' -or $pgUser -notmatch '^[A-Za-z0-9_]+$' -or $pgDb -notmatch '^[A-Za-z0-9_]+$') {
    Write-Host 'ERROR: Invalid Postgres identifier in credentials.env.' -ForegroundColor Red
    exit 1
}

function Test-TcpPortFree {
    param([int]$Port)
    try {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
        $listener.Start()
        $listener.Stop()
        return $true
    } catch {
        return $false
    }
}

function Update-ComposeAndEnvPort {
    param(
        [string]$ComposePath,
        [string]$CredPath,
        [string]$EnvPath,
        [int]$NewPort
    )
    if (Test-Path -LiteralPath $ComposePath) {
        $composeRaw = Get-Content -LiteralPath $ComposePath -Raw
        $composeUpdated = $composeRaw -replace '"127\.0\.0\.1:\d+:5432"', "`"127.0.0.1:${NewPort}:5432`""
        Set-Content -Path $ComposePath -Value $composeUpdated -NoNewline
    }
    if (Test-Path -LiteralPath $CredPath) {
        $credRaw = Get-Content -LiteralPath $CredPath -Raw
        if ($credRaw -match 'POSTGRES_PORT=\d+') {
            $credRaw = $credRaw -replace 'POSTGRES_PORT=\d+', "POSTGRES_PORT=$NewPort"
        } else {
            $credRaw = $credRaw.TrimEnd() + "`r`nPOSTGRES_PORT=$NewPort`r`n"
        }
        Set-Content -Path $CredPath -Value $credRaw -NoNewline
    }
    if (Test-Path -LiteralPath $EnvPath) {
        $envRaw = Get-Content -LiteralPath $EnvPath -Raw
        $envRaw = $envRaw -replace '@(127\.0\.0\.1|localhost):\d+/', "@`$1:${NewPort}/"
        Set-Content -Path $EnvPath -Value $envRaw -NoNewline
    }
}

# 4. Start or provision the PostgreSQL container and verify host port binding
Write-Host "[2/4] Ensuring PostgreSQL container '$pgContainer' is running with a valid host port..." -ForegroundColor Cyan
$ErrorActionPreference = 'Continue'
& $DockerExe start $pgContainer *> $null
if ($LASTEXITCODE -ne 0) {
    & $DockerExe compose -f $ComposeFile up -d
}
$mappedPort = (& $DockerExe port $pgContainer 5432/tcp 2>$null | Select-Object -First 1)
if ([string]::IsNullOrWhiteSpace($mappedPort)) {
    Write-Host "      WARN: Host port mapping for '$pgContainer' is empty (likely port conflict with WSL2/another service)." -ForegroundColor Yellow
    $chosenPort = @(15432, 25432, 35432, 45432) | Where-Object { Test-TcpPortFree -Port $_ } | Select-Object -First 1
    if (-not $chosenPort) {
        $ErrorActionPreference = $PrevEap
        Write-Host 'ERROR: No free dedicated PostgreSQL port found among 15432/25432/35432/45432.' -ForegroundColor Red
        exit 1
    }
    Write-Host "      Auto-healing: moving '$pgContainer' host port to dedicated 127.0.0.1:$chosenPort (data volume preserved)..." -ForegroundColor Cyan
    Update-ComposeAndEnvPort -ComposePath $ComposeFile -CredPath $CredFile -EnvPath (Join-Path $Root '.env.local') -NewPort $chosenPort
    & $DockerExe compose -f $ComposeFile up -d --force-recreate
    $mappedPort = (& $DockerExe port $pgContainer 5432/tcp 2>$null | Select-Object -First 1)
    if ([string]::IsNullOrWhiteSpace($mappedPort)) {
        $ErrorActionPreference = $PrevEap
        Write-Host "ERROR: Failed to verify host port binding for '$pgContainer' even on 127.0.0.1:$chosenPort." -ForegroundColor Red
        exit 1
    }
}
Write-Host "[2/4] Host port verified: $mappedPort" -ForegroundColor Green

$pgDeadline = (Get-Date).AddSeconds($PgTimeoutSec)
$pgReady = $false
while ((Get-Date) -lt $pgDeadline) {
    & $DockerExe exec $pgContainer pg_isready -U $pgUser -d $pgDb *> $null
    if ($LASTEXITCODE -eq 0) { $pgReady = $true; break }
    Start-Sleep -Seconds 2
}
$ErrorActionPreference = $PrevEap
if (-not $pgReady) {
    Write-Host "ERROR: PostgreSQL container '$pgContainer' did not become ready within ${PgTimeoutSec}s." -ForegroundColor Red
    exit 1
}
Write-Host "[2/4] PostgreSQL '$pgDb' is ready." -ForegroundColor Green

# 5. Apply companion migrations idempotently
$MigrationDirs = @(
    (Join-Path $Root 'repo\db\migrations'),
    (Join-Path $Root 'db\migrations')
)
$MigrationDir = $MigrationDirs | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if ($MigrationDir) {
    Write-Host "[3/4] Applying migrations from $MigrationDir ..." -ForegroundColor Cyan
    $sqlFiles = Get-ChildItem -LiteralPath $MigrationDir -Filter '*.sql' | Sort-Object Name
    $applied = 0
    $ErrorActionPreference = 'Continue'
    foreach ($file in $sqlFiles) {
        Get-Content -LiteralPath $file.FullName -Raw | & $DockerExe exec -i $pgContainer psql -U $pgUser -d $pgDb -v ON_ERROR_STOP=0 -q *> $null
        if ($LASTEXITCODE -eq 0) { $applied++ }
    }
    $ErrorActionPreference = $PrevEap
    Write-Host "[3/4] Migrations processed: $applied / $($sqlFiles.Count)." -ForegroundColor Green
} else {
    Write-Host '[3/4] No local db/migrations directory found; skipping migration replay.' -ForegroundColor Yellow
}

# 6. Force-restart local backend so it connects fresh to the ready database
#    (start-local-backend.ps1 skips restarting if an older stale process still answers /health)
$Stopper = Join-Path $Root 'stop-star-backend.ps1'
$Launcher = Join-Path $Root 'start-star-backend.ps1'
if (Test-Path -LiteralPath $Stopper) {
    Write-Host '[4/4] Stopping any stale star-api-rest process...' -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File $Stopper *> $null
    Start-Sleep -Seconds 1
}
$PidFile = Join-Path $Root '.star-local\star-api-rest.pid'
if (Test-Path -LiteralPath $PidFile) {
    $oldPid = (Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($oldPid -match '^\d+$') {
        Stop-Process -Id ([int]$oldPid) -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
    }
}
if (Test-Path -LiteralPath $Launcher) {
    Write-Host '[4/4] Starting fresh local star-api-rest backend...' -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File $Launcher
} else {
    Write-Host '[4/4] Done. Refresh the Star login page and sign in.' -ForegroundColor Green
}
