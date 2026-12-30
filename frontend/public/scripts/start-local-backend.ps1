# Star Local Backend Launcher (Windows PowerShell 5.1 & PowerShell 7+ compatible, ASCII / no BOM)
param(
    [switch]$Pull,
    [int]$Port = 8081,
    [string]$BindHost = '127.0.0.1',
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,
    [switch]$GenerateDevKeys,
    [switch]$Background,
    [int]$HealthTimeoutSec = 25
)

$ErrorActionPreference = 'Stop'

function Find-OpenSsl {
    $cmd = Get-Command openssl -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        (Join-Path $env:ProgramFiles 'Git\usr\bin\openssl.exe'),
        (Join-Path $env:ProgramFiles 'Git\mingw64\bin\openssl.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Git\usr\bin\openssl.exe')
    )
    foreach ($p in $candidates) {
        if ($p -and (Test-Path -LiteralPath $p -PathType Leaf)) {
            return $p
        }
    }
    return $null
}

function Test-BackendHealth {
    param(
        [string]$Url,
        [int]$TimeoutSec = 2
    )
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSec -ErrorAction Stop
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300)
    } catch {
        return $false
    }
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$MaybeRepoRoot = Split-Path -Parent $ScriptDir
$PrebuiltCandidates = @(
    (Join-Path $ScriptDir 'star-api-rest.exe'),
    (Join-Path $MaybeRepoRoot 'star-api-rest.exe')
)
$PrebuiltBinary = $PrebuiltCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
$RepoRoot = if (Test-Path -LiteralPath (Join-Path $MaybeRepoRoot 'Cargo.toml')) { $MaybeRepoRoot } else { $ScriptDir }
Set-Location $RepoRoot

$HealthUrl = "http://${BindHost}:${Port}/api/v1/health"
$LocalStateDir = Join-Path $RepoRoot '.star-local'
$LogsDir = Join-Path $LocalStateDir 'logs'
$PidFile = Join-Path $LocalStateDir 'star-api-rest.pid'
$OutLog = Join-Path $LogsDir 'star-api-rest.out.log'
$ErrLog = Join-Path $LogsDir 'star-api-rest.err.log'

Write-Host ''
Write-Host '==== Star Local Backend Launcher ====' -ForegroundColor Cyan
Write-Host "Root      : $RepoRoot"
Write-Host "Bind      : ${BindHost}:${Port}"
if ($PrebuiltBinary) {
    Write-Host "Mode      : Prebuilt Release Binary ($PrebuiltBinary)"
} else {
    Write-Host 'Mode      : Source Build (cargo run)'
}
Write-Host ("Launch    : " + $(if ($Background) { 'Background (detached)' } else { 'Foreground' }))
Write-Host ''

if ($Background -and (Test-BackendHealth -Url $HealthUrl -TimeoutSec 2)) {
    $existingPid = if (Test-Path -LiteralPath $PidFile) { (Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1) } else { 'unknown' }
    $staleReason = $null

    $existingProc = $null
    if ($existingPid -match '^\d+$') {
        $existingProc = Get-Process -Id ([int]$existingPid) -ErrorAction SilentlyContinue
    }
    if (-not $existingProc) {
        $existingProc = Get-Process -Name 'star-api-rest' -ErrorAction SilentlyContinue | Select-Object -First 1
    }

    if ($existingProc) {
        $procStartUtc = $existingProc.StartTime.ToUniversalTime()

        # Check if .env.local was updated after the running process started (e.g. DB port migration)
        $envLocalPath = Join-Path $RepoRoot '.env.local'
        if (Test-Path -LiteralPath $envLocalPath -PathType Leaf) {
            $envWriteUtc = (Get-Item -LiteralPath $envLocalPath).LastWriteTimeUtc
            if ($envWriteUtc -gt $procStartUtc.AddSeconds(2)) {
                $staleReason = '.env.local was modified after the backend started'
            }
        }

        # Check managed PostgreSQL container port binding and start time
        $ManagedPgComposeCheck = Join-Path $RepoRoot 'postgres\docker-compose.yml'
        if (-not $staleReason -and (Test-Path -LiteralPath $ManagedPgComposeCheck)) {
            $DockerCheck = Get-Command docker -ErrorAction SilentlyContinue
            if ($DockerCheck) {
                $pgContainerCheck = 'star-local-postgres'
                $pgCredCheck = Join-Path $RepoRoot 'postgres\credentials.env'
                if (Test-Path -LiteralPath $pgCredCheck) {
                    foreach ($line in Get-Content -LiteralPath $pgCredCheck -ErrorAction SilentlyContinue) {
                        if ($line -match '^\s*CONTAINER_NAME=(.+)$') { $pgContainerCheck = $Matches[1].Trim() }
                    }
                }
                if ($pgContainerCheck -match '^[A-Za-z0-9_.-]+$') {
                    $PrevEapCheck = $ErrorActionPreference
                    $ErrorActionPreference = 'Continue'
                    & $DockerCheck.Source info *> $null
                    if ($LASTEXITCODE -eq 0) {
                        $pgPortBind = (& $DockerCheck.Source port $pgContainerCheck '5432/tcp' 2>$null | Out-String).Trim()
                        if ([string]::IsNullOrWhiteSpace($pgPortBind)) {
                            Write-Host "WARN: Managed PostgreSQL container '$pgContainerCheck' has no host port binding (possible port conflict)." -ForegroundColor Yellow
                            Write-Host '      Run setup-local-db.ps1 to automatically migrate to a free dedicated port.' -ForegroundColor Yellow
                        }
                        $pgStartedRaw = (& $DockerCheck.Source inspect -f '{{.State.StartedAt}}' $pgContainerCheck 2>$null | Select-Object -First 1)
                        if ($pgStartedRaw) {
                            try {
                                $pgStartedUtc = [DateTimeOffset]::Parse($pgStartedRaw).UtcDateTime
                                if ($pgStartedUtc -gt $procStartUtc.AddSeconds(2)) {
                                    $staleReason = "PostgreSQL container '$pgContainerCheck' restarted after the backend started"
                                }
                            } catch {}
                        }
                    }
                    $ErrorActionPreference = $PrevEapCheck
                }
            }
        }
    }

    if (-not $staleReason) {
        Write-Host "Star local backend is already running and healthy at http://${BindHost}:${Port} (PID: $existingPid)" -ForegroundColor Green
        exit 0
    }
    Write-Host "Restarting stale local backend (PID: $existingPid): $staleReason" -ForegroundColor Yellow
}

if ($Pull) {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git'))) {
        Write-Host 'ERROR: -Pull requires a git clone repository.' -ForegroundColor Red
        exit 1
    }
    $GitCmd = Get-Command git -ErrorAction SilentlyContinue
    if (-not $GitCmd) {
        Write-Host 'ERROR: git not found in PATH.' -ForegroundColor Red
        exit 1
    }
    Write-Host '[1/4] Updating repository from GitHub (fast-forward)...' -ForegroundColor Cyan
    & $GitCmd.Source -C $RepoRoot pull --ff-only
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'ERROR: git pull --ff-only failed. Resolve local branch state first.' -ForegroundColor Red
        exit 1
    }
}

$CargoCmd = $null
if (-not $PrebuiltBinary) {
    $CargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
    if (-not $CargoCmd) {
        Write-Host 'ERROR: Rust cargo not found in PATH and no prebuilt star-api-rest.exe found.' -ForegroundColor Red
        exit 1
    }
}

# Load local .env / .env.local if variables are not already in environment (never print values)
foreach ($EnvFile in @('.env.local', '.env', 'frontend\.env.local')) {
    $FullEnv = Join-Path $RepoRoot $EnvFile
    if (Test-Path -LiteralPath $FullEnv) {
        foreach ($Line in Get-Content -LiteralPath $FullEnv) {
            if ($Line -match '^\s*([^#\s=]+)\s*=\s*(.+)\s*$') {
                $Key = $Matches[1].Trim()
                $Val = $Matches[2].Trim().Trim('"').Trim("'")
                if (-not [Environment]::GetEnvironmentVariable($Key, 'Process')) {
                    [Environment]::SetEnvironmentVariable($Key, $Val, 'Process')
                }
            }
        }
    }
}

if (-not [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    $env:DATABASE_URL = $DatabaseUrl
}

if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
    Write-Host 'ERROR: DATABASE_URL is required to start star-api-rest.' -ForegroundColor Red
    Write-Host 'Pass -DatabaseUrl "postgres://..." or set DATABASE_URL in .env.local' -ForegroundColor Yellow
    exit 1
}

# If a managed Docker PostgreSQL compose file exists under RepoRoot\postgres, ensure the container is running
$ManagedPgCompose = Join-Path $RepoRoot 'postgres\docker-compose.yml'
if (Test-Path -LiteralPath $ManagedPgCompose) {
    $DockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if ($DockerCmd) {
        $pgContainer = 'star-local-postgres'
        $pgCredFile = Join-Path $RepoRoot 'postgres\credentials.env'
        $pgUser = 'star'
        $pgDb = 'star'
        if (Test-Path -LiteralPath $pgCredFile) {
            foreach ($line in Get-Content -LiteralPath $pgCredFile -ErrorAction SilentlyContinue) {
                if ($line -match '^\s*CONTAINER_NAME=(.+)$') { $pgContainer = $Matches[1].Trim() }
                elseif ($line -match '^\s*POSTGRES_USER=(.+)$') { $pgUser = $Matches[1].Trim() }
                elseif ($line -match '^\s*POSTGRES_DB=(.+)$') { $pgDb = $Matches[1].Trim() }
            }
        }
        if ($pgContainer -notmatch '^[A-Za-z0-9_.-]+$' -or $pgUser -notmatch '^[A-Za-z0-9_]+$' -or $pgDb -notmatch '^[A-Za-z0-9_]+$') {
            Write-Host 'WARN: Ignoring invalid managed Postgres identifier in credentials.env.' -ForegroundColor Yellow
        } else {
            $PrevEap = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            & $DockerCmd.Source info *> $null
            if ($LASTEXITCODE -ne 0) {
                Write-Host 'WARN: Docker engine is not running; start Docker Desktop if managed PostgreSQL is unavailable.' -ForegroundColor Yellow
            } else {
                $runningState = (& $DockerCmd.Source inspect -f '{{.State.Running}}' $pgContainer 2>$null | Select-Object -First 1)
                if ($runningState -ne 'true') {
                    Write-Host "Starting managed Docker PostgreSQL container '$pgContainer'..." -ForegroundColor Cyan
                    & $DockerCmd.Source start $pgContainer *> $null
                    if ($LASTEXITCODE -ne 0) {
                        & $DockerCmd.Source compose -f $ManagedPgCompose up -d *> $null
                    }
                    $pgDeadline = (Get-Date).AddSeconds(30)
                    while ((Get-Date) -lt $pgDeadline) {
                        & $DockerCmd.Source exec $pgContainer pg_isready -U $pgUser -d $pgDb *> $null
                        if ($LASTEXITCODE -eq 0) { break }
                        Start-Sleep -Seconds 1
                    }
                }
            }
            $ErrorActionPreference = $PrevEap
        }
    }
}

if (-not [string]::IsNullOrWhiteSpace($GoogleClientId)) {
    $env:GOOGLE_CLIENT_ID = $GoogleClientId.Trim()
} elseif ([string]::IsNullOrWhiteSpace($env:GOOGLE_CLIENT_ID) -and -not [string]::IsNullOrWhiteSpace($env:NEXT_PUBLIC_GOOGLE_CLIENT_ID)) {
    $env:GOOGLE_CLIENT_ID = $env:NEXT_PUBLIC_GOOGLE_CLIENT_ID.Trim()
}
if ([string]::IsNullOrWhiteSpace($env:GOOGLE_CLIENT_ID)) {
    try {
        $pubCfg = Invoke-RestMethod -Uri 'https://star-ca.vercel.app/api/auth/public-config' -TimeoutSec 3
        if ($pubCfg -and -not [string]::IsNullOrWhiteSpace($pubCfg.google_client_id)) {
            $env:GOOGLE_CLIENT_ID = $pubCfg.google_client_id.Trim()
        }
    } catch {
        Write-Host 'WARN: GOOGLE_CLIENT_ID is not configured; Google login on local backend will return 503.' -ForegroundColor Yellow
    }
}

$LocalJwtDir = Join-Path $LocalStateDir 'jwt'
$PrivPath = Join-Path $LocalJwtDir 'private.pem'
$PubPath = Join-Path $LocalJwtDir 'public.pem'

if ([string]::IsNullOrWhiteSpace($env:JWT_PRIVATE_KEY_PEM) -and $GenerateDevKeys) {
    $OpenSslPath = Find-OpenSsl
    if (-not $OpenSslPath) {
        Write-Host 'ERROR: openssl is required for -GenerateDevKeys (install Git for Windows or OpenSSL).' -ForegroundColor Red
        exit 1
    }
    New-Item -ItemType Directory -Path $LocalJwtDir -Force | Out-Null
    if (-not (Test-Path -LiteralPath $PrivPath) -or -not (Test-Path -LiteralPath $PubPath)) {
        $PrevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & $OpenSslPath genrsa -out $PrivPath 2048 *> $null
        if ($LASTEXITCODE -eq 0) {
            & $OpenSslPath rsa -in $PrivPath -pubout -out $PubPath *> $null
        }
        $ErrorActionPreference = $PrevEap
        if ($LASTEXITCODE -ne 0) {
            Write-Host 'ERROR: openssl failed to generate dev RSA keys.' -ForegroundColor Red
            exit 1
        }
    }
    $env:JWT_PRIVATE_KEY_PEM = Get-Content -LiteralPath $PrivPath -Raw
    $env:JWT_PUBLIC_KEY_PEM = Get-Content -LiteralPath $PubPath -Raw
    Write-Host '[2/4] Loaded local dev RSA JWT keys from .star-local/jwt/' -ForegroundColor Green
}

$env:STAR_LOCAL_INSTALL_ROOT = $RepoRoot
$env:STAR_API_REST_BIND_ADDR = "${BindHost}:${Port}"

if ($Background) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null

    if (Test-Path -LiteralPath $PidFile) {
        $oldPidRaw = Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($oldPidRaw -match '^\d+$') {
            $oldProc = Get-Process -Id ([int]$oldPidRaw) -ErrorAction SilentlyContinue
            if ($oldProc -and $oldProc.ProcessName -match 'star-api-rest|cargo') {
                try { Stop-Process -Id $oldProc.Id -Force -ErrorAction SilentlyContinue } catch {}
            }
        }
    }

    Write-Host "[3/4] Starting star-api-rest in background on http://${BindHost}:${Port} ..." -ForegroundColor Cyan
    if ($PrebuiltBinary) {
        $proc = Start-Process -FilePath $PrebuiltBinary -WorkingDirectory $RepoRoot -WindowStyle Hidden -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog -PassThru
    } else {
        $cargoArgs = @('run', '--manifest-path', (Join-Path $RepoRoot 'Cargo.toml'), '-p', 'star-api-rest', '--bin', 'star-api-rest')
        $proc = Start-Process -FilePath $CargoCmd.Source -ArgumentList $cargoArgs -WorkingDirectory $RepoRoot -WindowStyle Hidden -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog -PassThru
    }

    Set-Content -LiteralPath $PidFile -Value $proc.Id -Encoding Ascii

    $deadline = (Get-Date).AddSeconds($HealthTimeoutSec)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        if ($proc.HasExited) {
            break
        }
        if (Test-BackendHealth -Url $HealthUrl -TimeoutSec 2) {
            $healthy = $true
            break
        }
        Start-Sleep -Milliseconds 500
    }

    if ($healthy) {
        Write-Host "[4/4] Star local backend is running in background!" -ForegroundColor Green
        Write-Host "      URL : http://${BindHost}:${Port}" -ForegroundColor Green
        Write-Host "      PID : $($proc.Id) (saved to $PidFile)" -ForegroundColor Gray
        Write-Host "      Logs: $OutLog" -ForegroundColor Gray
        Write-Host "            $ErrLog" -ForegroundColor Gray
        exit 0
    }

    if ($proc.HasExited) {
        Write-Host "ERROR: star-api-rest exited early (exit code: $($proc.ExitCode))." -ForegroundColor Red
        if (Test-Path -LiteralPath $ErrLog) {
            Write-Host '--- Recent stderr ---' -ForegroundColor Yellow
            Get-Content -LiteralPath $ErrLog -Tail 30
        }
        if (Test-Path -LiteralPath $OutLog) {
            Write-Host '--- Recent stdout ---' -ForegroundColor Yellow
            Get-Content -LiteralPath $OutLog -Tail 20
        }
        exit 1
    }

    Write-Host "WARN: Background process started (PID: $($proc.Id)), but $HealthUrl did not respond within ${HealthTimeoutSec}s." -ForegroundColor Yellow
    Write-Host "      Check logs: $ErrLog" -ForegroundColor Yellow
    exit 0
}

Write-Host "[3/4] Starting star-api-rest on http://${BindHost}:${Port} ..." -ForegroundColor Cyan
Write-Host '      Press Ctrl+C to stop. In Star UI (Login / Settings), select "Local Backend".' -ForegroundColor Gray
Write-Host ''

if ($PrebuiltBinary) {
    & $PrebuiltBinary
} else {
    & $CargoCmd.Source run --manifest-path (Join-Path $RepoRoot 'Cargo.toml') -p star-api-rest --bin star-api-rest
}
exit $LASTEXITCODE
