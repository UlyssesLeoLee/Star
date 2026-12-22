# Star Local Backend One-Command Installer (Windows PowerShell 5.1 & PowerShell 7+ compatible, ASCII / no BOM)
# Supports selecting target drive, downloading GitHub Release package (with source-build fallback),
# configuring DATABASE_URL and dev JWT keys, and auto-starting star-api-rest in the background.
param(
    [string]$InstallDrive = $env:STAR_INSTALL_DRIVE,
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,
    [int]$Port = 8081,
    [int]$PgPort = 5432,
    [string]$PgImage = 'pgvector/pgvector:pg18',
    [switch]$SkipDockerPostgres,
    [switch]$SkipStart,
    [switch]$Foreground
)

$ErrorActionPreference = 'Stop'

function Format-DriveLetter {
    param([string]$Raw)
    if ([string]::IsNullOrWhiteSpace($Raw)) { return '' }
    return $Raw.Trim().TrimEnd(':').ToUpperInvariant()
}

function Select-InstallDrive {
    param([string]$RequestedDrive)

    $drives = Get-PSDrive -PSProvider FileSystem |
        Where-Object { $_.Name.Length -eq 1 -and ($_.Free -ne $null) } |
        Sort-Object Name

    if (-not $drives) {
        throw 'No available local filesystem drives detected.'
    }

    Write-Host ''
    Write-Host '==== Available Install Drives ====' -ForegroundColor Cyan
    foreach ($d in $drives) {
        $freeGb = [math]::Round($d.Free / 1GB, 2)
        $usedGb = [math]::Round($d.Used / 1GB, 2)
        Write-Host ("  [{0}:]  Free: {1,8:N2} GB  (Used: {2,8:N2} GB)" -f $d.Name, $freeGb, $usedGb)
    }
    Write-Host ''

    $chosen = Format-DriveLetter -Raw $RequestedDrive
    if ([string]::IsNullOrWhiteSpace($chosen)) {
        $defaultDrive = if ($drives | Where-Object { $_.Name -eq 'D' }) { 'D' } else { $drives[0].Name }
        $answer = Read-Host "Select install drive letter (e.g. D, press Enter for default ${defaultDrive})"
        $chosen = if ([string]::IsNullOrWhiteSpace($answer)) { $defaultDrive } else { Format-DriveLetter -Raw $answer }
    }

    $matched = $drives | Where-Object { $_.Name -eq $chosen } | Select-Object -First 1
    if (-not $matched) {
        throw "Invalid drive letter: '${chosen}:'. Please choose from the available drives listed above."
    }
    if ($matched.Free -lt 512MB) {
        throw "Selected drive ${chosen}: has less than 512 MB free space. Please choose another drive."
    }
    return $chosen
}

function Invoke-NativeSafe {
    param(
        [string]$Exe,
        [string[]]$ArgList
    )
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $Exe @ArgList
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    return $code
}

function New-RandomPgPassword {
    param([int]$Length = 24)
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    $sb = New-Object System.Text.StringBuilder $Length
    foreach ($b in $bytes) {
        [void]$sb.Append($chars[$b % $chars.Length])
    }
    return $sb.ToString()
}

function Test-TcpPortInUse {
    param([int]$PortNumber)
    $listener = $null
    try {
        $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $PortNumber)
        $listener.Start()
        return $false
    } catch {
        return $true
    } finally {
        if ($listener) { $listener.Stop() }
    }
}

function Ensure-DockerEngineReady {
    param(
        [string]$DockerExe,
        [int]$TimeoutSec = 90
    )
    $rc = Invoke-NativeSafe -Exe $DockerExe -ArgList @('info')
    if ($rc -eq 0) { return $true }

    Write-Host '      Docker engine is not running; starting Docker Desktop...' -ForegroundColor Yellow
    $ddExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (Test-Path -LiteralPath $ddExe) {
        Start-Process -FilePath $ddExe | Out-Null
    } else {
        Start-Process -FilePath $DockerExe -ArgumentList @('desktop', 'start') -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null
    }

    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 2
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & $DockerExe info *> $null
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($code -eq 0) {
            Write-Host '      Docker engine is ready.' -ForegroundColor Green
            return $true
        }
    }
    return $false
}

function Set-EnvFileValue {
    param(
        [string]$Path,
        [string]$Key,
        [string]$Value
    )
    $lines = New-Object System.Collections.Generic.List[string]
    if (Test-Path -LiteralPath $Path) {
        foreach ($line in Get-Content -LiteralPath $Path -ErrorAction SilentlyContinue) {
            if ($line -match ("^\s*" + [regex]::Escape($Key) + "\s*=")) {
                continue
            }
            [void]$lines.Add($line)
        }
    }
    [void]$lines.Add("${Key}=${Value}")
    $lines | Set-Content -LiteralPath $Path -Encoding Ascii
}

function Ensure-DockerPostgres {
    param(
        [string]$InstallRoot,
        [int]$PreferredPort = 5432,
        [string]$Image = 'pgvector/pgvector:pg18',
        [string]$ContainerName = 'star-local-postgres'
    )

    if ($Image -notmatch '^[A-Za-z0-9._/:@-]+$') {
        throw "Invalid Docker Postgres image specifier: '$Image'."
    }
    if ($ContainerName -notmatch '^[A-Za-z0-9_.-]+$') {
        throw "Invalid Docker container name: '$ContainerName'."
    }

    $DockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $DockerCmd) {
        throw 'Docker CLI not found in PATH. Install Docker Desktop (https://www.docker.com/products/docker-desktop/) or provide an existing DATABASE_URL.'
    }
    $DockerExe = $DockerCmd.Source

    if (-not (Ensure-DockerEngineReady -DockerExe $DockerExe -TimeoutSec 90)) {
        throw 'Docker engine did not become ready within 90s. Start Docker Desktop manually and retry.'
    }

    $PgRoot = Join-Path $InstallRoot 'postgres'
    $PgDataDir = Join-Path $PgRoot 'data'
    $PgInitDir = Join-Path $PgRoot 'init'
    $PgCredFile = Join-Path $PgRoot 'credentials.env'
    $PgComposeFile = Join-Path $PgRoot 'docker-compose.yml'
    New-Item -ItemType Directory -Path $PgDataDir -Force | Out-Null
    New-Item -ItemType Directory -Path $PgInitDir -Force | Out-Null

    $pgUser = 'star'
    $pgDb = 'star'
    $pgPassword = $null
    $platformAdminPass = $null
    $chosenPort = $PreferredPort

    if (Test-Path -LiteralPath $PgCredFile) {
        foreach ($line in Get-Content -LiteralPath $PgCredFile -ErrorAction SilentlyContinue) {
            if ($line -match '^\s*POSTGRES_USER=(.+)$') { $pgUser = $Matches[1].Trim() }
            elseif ($line -match '^\s*POSTGRES_DB=(.+)$') { $pgDb = $Matches[1].Trim() }
            elseif ($line -match '^\s*POSTGRES_PASSWORD=(.+)$') { $pgPassword = $Matches[1].Trim() }
            elseif ($line -match '^\s*PLATFORM_ADMIN_PASSWORD=(.+)$') { $platformAdminPass = $Matches[1].Trim() }
            elseif ($line -match '^\s*POSTGRES_PORT=(\d+)$') { $chosenPort = [int]$Matches[1] }
        }
    }
    if ($pgUser -notmatch '^[A-Za-z0-9_]+$' -or $pgDb -notmatch '^[A-Za-z0-9_]+$') {
        throw 'Invalid POSTGRES_USER or POSTGRES_DB value in credentials.env.'
    }
    if ([string]::IsNullOrWhiteSpace($platformAdminPass)) {
        $platformAdminPass = New-RandomPgPassword -Length 28
    }

    $InitSqlPath = Join-Path $PgInitDir '01-enable-pgvector.sql'
    @(
        "CREATE EXTENSION IF NOT EXISTS vector;"
        "DO `$`$"
        "BEGIN"
        "    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'platform_admin') THEN"
        "        CREATE ROLE platform_admin LOGIN PASSWORD '$platformAdminPass' BYPASSRLS;"
        "    END IF;"
        "END"
        "`$`$;"
        "CREATE TABLE IF NOT EXISTS public.audit_audit_event ("
        "    audit_event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        "    event_type text NOT NULL,"
        "    resource_id uuid,"
        "    tenant_id uuid,"
        "    payload jsonb NOT NULL,"
        "    occurred_at timestamptz NOT NULL"
        ");"
        "CREATE OR REPLACE FUNCTION public.audit_audit_event() RETURNS trigger"
        "    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS `$`$"
        "BEGIN"
        "    INSERT INTO public.audit_audit_event(event_type, resource_id, tenant_id, payload, occurred_at)"
        "    VALUES (TG_OP, NEW.id, NEW.tenant_id, to_jsonb(NEW), transaction_timestamp());"
        "    RETURN NEW;"
        "END `$`$;"
        "CREATE OR REPLACE FUNCTION public.scd_type2_close() RETURNS trigger"
        "    LANGUAGE plpgsql AS `$`$ BEGIN RETURN NEW; END `$`$;"
        "CREATE OR REPLACE FUNCTION public.audit_trigger_func() RETURNS trigger"
        "    LANGUAGE plpgsql AS `$`$ BEGIN RETURN COALESCE(NEW, OLD); END `$`$;"
        "CREATE TABLE IF NOT EXISTS public.schema_migrations ("
        "    version TEXT PRIMARY KEY,"
        "    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()"
        ");"
    ) | Set-Content -LiteralPath $InitSqlPath -Encoding Ascii

    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $existingId = (& $DockerExe ps -a --filter "name=^/${ContainerName}$" --format '{{.ID}}' 2>$null | Select-Object -First 1)
    $ErrorActionPreference = $prev

    if (-not [string]::IsNullOrWhiteSpace($existingId)) {
        if ([string]::IsNullOrWhiteSpace($pgPassword)) {
            throw "Existing container '$ContainerName' found, but $PgCredFile is missing POSTGRES_PASSWORD. Pass -DatabaseUrl explicitly or remove the container to recreate."
        }
        Write-Host "      Found existing Docker PostgreSQL container '$ContainerName'; ensuring it is running..." -ForegroundColor Cyan
        $rcStart = Invoke-NativeSafe -Exe $DockerExe -ArgList @('start', $ContainerName)
        if ($rcStart -ne 0) {
            throw "Failed to start existing container '$ContainerName'."
        }
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $portMapping = (& $DockerExe port $ContainerName 5432/tcp 2>$null | Select-Object -First 1)
        $ErrorActionPreference = $prev
        if ($portMapping -match ':(\d+)$') {
            $chosenPort = [int]$Matches[1]
        }
    } else {
        if ([string]::IsNullOrWhiteSpace($pgPassword)) {
            $pgPassword = New-RandomPgPassword -Length 24
        }

        $portCandidates = @($PreferredPort, 5432, 5433, 55432, 55433) | Select-Object -Unique
        $pickedPort = $null
        foreach ($p in $portCandidates) {
            if (-not (Test-TcpPortInUse -PortNumber $p)) {
                $pickedPort = $p
                break
            }
        }
        if (-not $pickedPort) {
            throw 'No available local TCP port found for Docker PostgreSQL (tried 5432, 5433, 55432, 55433).'
        }
        $chosenPort = $pickedPort

        @(
            "POSTGRES_USER=$pgUser"
            "POSTGRES_PASSWORD=$pgPassword"
            "PLATFORM_ADMIN_PASSWORD=$platformAdminPass"
            "POSTGRES_DB=$pgDb"
            "POSTGRES_PORT=$chosenPort"
            "POSTGRES_IMAGE=$Image"
            "CONTAINER_NAME=$ContainerName"
        ) | Set-Content -LiteralPath $PgCredFile -Encoding Ascii

        $dataMount = ($PgDataDir -replace '\\', '/')
        $initMount = ($PgInitDir -replace '\\', '/')
        @(
            "services:"
            "  postgres:"
            "    image: $Image"
            "    container_name: $ContainerName"
            "    restart: unless-stopped"
            "    environment:"
            "      POSTGRES_USER: $pgUser"
            "      POSTGRES_PASSWORD: $pgPassword"
            "      POSTGRES_DB: $pgDb"
            "    ports:"
            "      - `"127.0.0.1:${chosenPort}:5432`""
            "    volumes:"
            "      - `"${dataMount}:/var/lib/postgresql`""
            "      - `"${initMount}:/docker-entrypoint-initdb.d:ro`""
            "    healthcheck:"
            "      test: [`"CMD-SHELL`", `"pg_isready -U $pgUser -d $pgDb`"]"
            "      interval: 5s"
            "      timeout: 5s"
            "      retries: 10"
        ) | Set-Content -LiteralPath $PgComposeFile -Encoding Ascii

        Write-Host "      Pulling Docker image $Image ..." -ForegroundColor Cyan
        $rcPull = Invoke-NativeSafe -Exe $DockerExe -ArgList @('pull', $Image)
        if ($rcPull -ne 0) {
            throw "Failed to pull Docker image $Image. Check Docker network connectivity."
        }

        Write-Host "      Starting $ContainerName on 127.0.0.1:${chosenPort} (data: $PgDataDir)..." -ForegroundColor Cyan
        $rcUp = Invoke-NativeSafe -Exe $DockerExe -ArgList @('compose', '-f', $PgComposeFile, 'up', '-d')
        if ($rcUp -ne 0) {
            throw "docker compose up failed for $PgComposeFile."
        }
    }

    Write-Host '      Waiting for PostgreSQL to accept connections...' -ForegroundColor Cyan
    $pgReady = $false
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & $DockerExe exec $ContainerName psql -U $pgUser -d $pgDb -tAc 'SELECT 1' *> $null
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($code -eq 0) {
            $pgReady = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (-not $pgReady) {
        throw "PostgreSQL container '$ContainerName' did not become ready within 60s."
    }

    Write-Host '      Ensuring pgvector extension and bootstrap prerequisites are enabled...' -ForegroundColor Cyan
    $rcExt = Invoke-NativeSafe -Exe $DockerExe -ArgList @('exec', '-i', $ContainerName, 'psql', '-U', $pgUser, '-d', $pgDb, '-f', '/docker-entrypoint-initdb.d/01-enable-pgvector.sql')
    if ($rcExt -ne 0) {
        throw 'Failed to enable pgvector extension and bootstrap SQL in PostgreSQL container.'
    }

    $MigrationsDir = @(
        (Join-Path $InstallRoot 'repo\db\migrations'),
        (Join-Path $InstallRoot 'db\migrations')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Container } | Select-Object -First 1

    if ($MigrationsDir) {
        Write-Host "      Applying database migrations from $MigrationsDir ..." -ForegroundColor Cyan
        $migFiles = Get-ChildItem -LiteralPath $MigrationsDir -Filter '*.sql' | Sort-Object Name
        $prev = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $appliedSet = @{}
        (& $DockerExe exec $ContainerName psql -U $pgUser -d $pgDb -tAc 'SELECT version FROM schema_migrations;' 2>$null) | ForEach-Object {
            if ($_ -and -not [string]::IsNullOrWhiteSpace($_)) { $appliedSet[$_.Trim()] = $true }
        }
        $appliedCount = 0
        for ($pass = 1; $pass -le 2; $pass++) {
            $passApplied = 0
            foreach ($mf in $migFiles) {
                $ver = $mf.BaseName
                if ($ver -notmatch '^[A-Za-z0-9_.-]+$') { continue }
                if ($appliedSet.ContainsKey($ver)) { continue }
                Get-Content -LiteralPath $mf.FullName -Raw | & $DockerExe exec -i $ContainerName psql --single-transaction -v ON_ERROR_STOP=1 -U $pgUser -d $pgDb *> $null
                if ($LASTEXITCODE -eq 0) {
                    $safeVer = $ver -replace "'", "''"
                    & $DockerExe exec $ContainerName psql -U $pgUser -d $pgDb -c "INSERT INTO schema_migrations (version) VALUES ('$safeVer') ON CONFLICT DO NOTHING;" *> $null
                    $appliedSet[$ver] = $true
                    $passApplied++
                    $appliedCount++
                }
            }
            if ($passApplied -eq 0) { break }
        }
        $ErrorActionPreference = $prev
        $pendingMigs = @($migFiles | Where-Object { -not $appliedSet.ContainsKey($_.BaseName) } | ForEach-Object { $_.BaseName })
        if ($pendingMigs.Count -gt 0) {
            Write-Host "      WARN: $($pendingMigs.Count) migration(s) did not apply cleanly: $($pendingMigs -join ', ')" -ForegroundColor Yellow
        } else {
            Write-Host "      Database migrations up to date (newly applied: $appliedCount, total: $($appliedSet.Count)/$($migFiles.Count))" -ForegroundColor Green
        }
    }

    if ([string]::IsNullOrWhiteSpace($pgPassword)) {
        throw "Existing container '$ContainerName' found, but $PgCredFile is missing POSTGRES_PASSWORD. Pass -DatabaseUrl explicitly or remove the container to recreate."
    }

    $connUrl = "postgres://${pgUser}:${pgPassword}@127.0.0.1:${chosenPort}/${pgDb}"
    Write-Host "      Docker PostgreSQL + pgvector is ready (data: $PgDataDir)" -ForegroundColor Green
    return $connUrl
}

Write-Host ''
Write-Host '======================================================' -ForegroundColor Cyan
Write-Host '   Star Local Backend One-Command Installer           ' -ForegroundColor Cyan
Write-Host '======================================================' -ForegroundColor Cyan

$DriveLetter = Select-InstallDrive -RequestedDrive $InstallDrive
$InstallRoot = "${DriveLetter}:\StarBackend"
$TempDir = Join-Path $InstallRoot '.tmp'
New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

# Keep temp/cargo artifacts on the chosen drive so C: is not filled
$env:TEMP = $TempDir
$env:TMP = $TempDir

Write-Host "[1/5] Install directory: $InstallRoot" -ForegroundColor Green

# Try fetching latest GitHub Release windows-x86_64 startup package first
$RepoApi = 'https://api.github.com/repos/UlyssesLeoLee/Star/releases/latest'
$InstalledBinary = $false
try {
    Write-Host '[2/5] Checking GitHub Release for prebuilt Windows package...' -ForegroundColor Cyan
    $release = Invoke-RestMethod -Uri $RepoApi -Headers @{ 'User-Agent' = 'Star-Installer' } -TimeoutSec 15
    $zipAsset = $release.assets | Where-Object { $_.name -match '^star-local-server-.*-windows-x86_64\.zip$' } | Select-Object -First 1
    if ($zipAsset) {
        $zipPath = Join-Path $TempDir $zipAsset.name
        Write-Host "      Downloading $($zipAsset.name)..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zipPath -UseBasicParsing -TimeoutSec 120
        Expand-Archive -Path $zipPath -DestinationPath $TempDir -Force
        $extracted = Get-ChildItem -Path $TempDir -Recurse -Filter 'star-api-rest.exe' | Select-Object -First 1
        if ($extracted) {
            Copy-Item -Path (Join-Path $extracted.DirectoryName '*') -Destination $InstallRoot -Recurse -Force
            $InstalledBinary = $true
            Write-Host "      Extracted prebuilt package to $InstallRoot" -ForegroundColor Green
        }
    }
} catch {
    Write-Host '      No prebuilt Windows release package found; falling back to source build.' -ForegroundColor Yellow
}

if (-not $InstalledBinary) {
    Write-Host '[2/5] Source-build install mode (GitHub -> local cargo build)...' -ForegroundColor Cyan
    $RepoDir = Join-Path $InstallRoot 'repo'
    $GitCmd = Get-Command git -ErrorAction SilentlyContinue
    if (-not $GitCmd) {
        throw 'git not found in PATH. Please install Git for Windows (https://git-scm.com/).'
    }
    $InstallBranch = if ([string]::IsNullOrWhiteSpace($env:STAR_INSTALL_BRANCH)) { 'dev' } else { $env:STAR_INSTALL_BRANCH.Trim() }
    $NeedsClone = -not (Test-Path -LiteralPath (Join-Path $RepoDir '.git'))
    if (-not $NeedsClone) {
        Write-Host "      Updating managed repository $RepoDir (branch: $InstallBranch)..." -ForegroundColor Cyan
        $rcFetch = Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('-C', $RepoDir, 'fetch', '--depth', '1', 'origin', $InstallBranch)
        $rcReset = if ($rcFetch -eq 0) { Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('-C', $RepoDir, 'reset', '--hard', 'FETCH_HEAD') } else { $rcFetch }
        if ($rcReset -eq 0) {
            Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('-C', $RepoDir, 'clean', '-fd') | Out-Null
        } else {
            Write-Host '      Managed repo update failed; re-cloning a clean copy...' -ForegroundColor Yellow
            Remove-Item -LiteralPath $RepoDir -Recurse -Force -ErrorAction SilentlyContinue
            $NeedsClone = $true
        }
    }
    if ($NeedsClone) {
        Write-Host "      Cloning repository to $RepoDir (branch: $InstallBranch)..." -ForegroundColor Cyan
        $rc = Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('clone', '--depth', '1', '--branch', $InstallBranch, 'https://github.com/UlyssesLeoLee/Star.git', $RepoDir)
        if ($rc -ne 0) { throw 'git clone failed. Please check network connectivity.' }
    }

    $CargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
    if (-not $CargoCmd) {
        throw 'Rust cargo not found in PATH. Please install Rustup (https://rustup.rs/) and retry.'
    }
    $env:CARGO_HOME = Join-Path $InstallRoot 'cargo-home'
    $env:CARGO_TARGET_DIR = Join-Path $InstallRoot 'cargo-target'
    Write-Host "      Building star-api-rest (target dir: $($env:CARGO_TARGET_DIR))..." -ForegroundColor Cyan
    $rc = Invoke-NativeSafe -Exe $CargoCmd.Source -ArgList @('build', '--release', '--manifest-path', (Join-Path $RepoDir 'Cargo.toml'), '-p', 'star-api-rest', '--bin', 'star-api-rest')
    if ($rc -ne 0) { throw 'cargo build failed.' }

    Copy-Item -Path (Join-Path $env:CARGO_TARGET_DIR 'release\star-api-rest.exe') -Destination (Join-Path $InstallRoot 'star-api-rest.exe') -Force
    Copy-Item -Path (Join-Path $RepoDir 'scripts\start-local-backend.ps1') -Destination (Join-Path $InstallRoot 'start-local-backend.ps1') -Force
    Write-Host "      Built and installed star-api-rest.exe to $InstallRoot" -ForegroundColor Green
}

# Ensure latest background-capable start-local-backend.ps1 is installed (fallback to local copy if offline)
try {
    $LatestStartScript = Join-Path $InstallRoot 'start-local-backend.ps1'
    Invoke-WebRequest -Uri 'https://star-ca.vercel.app/scripts/start-local-backend.ps1' -OutFile $LatestStartScript -UseBasicParsing -TimeoutSec 15
} catch {
    # Keep start-local-backend.ps1 from release package or cloned repo
}

# Configure .env.local if DATABASE_URL provided or missing
$EnvLocalPath = Join-Path $InstallRoot '.env.local'
if (-not (Test-Path -LiteralPath $EnvLocalPath) -and [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    Write-Host '[3/5] Configure database connection (DATABASE_URL)...' -ForegroundColor Cyan
    $HasDocker = [bool](Get-Command docker -ErrorAction SilentlyContinue)
    if ($HasDocker -and -not $SkipDockerPostgres) {
        $dbChoice = Read-Host "Auto-deploy Docker PostgreSQL 18 + pgvector in $InstallRoot\postgres? [Y/n] (or paste existing DATABASE_URL)"
        if ([string]::IsNullOrWhiteSpace($dbChoice) -or $dbChoice.Trim() -match '^(y|yes)$') {
            $DatabaseUrl = Ensure-DockerPostgres -InstallRoot $InstallRoot -PreferredPort $PgPort -Image $PgImage
        } elseif ($dbChoice.Trim() -match '^postgres(ql)?://') {
            $DatabaseUrl = $dbChoice.Trim()
        } else {
            $DatabaseUrl = Read-Host 'Enter PostgreSQL DATABASE_URL (e.g. postgres://user:pass@host/db)'
        }
    } else {
        $DatabaseUrl = Read-Host 'Enter PostgreSQL DATABASE_URL (e.g. postgres://user:pass@host/db)'
    }
}
if (-not [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    Set-EnvFileValue -Path $EnvLocalPath -Key 'DATABASE_URL' -Value $DatabaseUrl
    Write-Host "      Saved configuration to $EnvLocalPath" -ForegroundColor Green
} elseif (Test-Path -LiteralPath $EnvLocalPath) {
    Write-Host "[3/5] Reusing existing configuration $EnvLocalPath" -ForegroundColor Green
}

# Ensure GOOGLE_CLIENT_ID is present so Vercel web Google Login works against local backend
if ([string]::IsNullOrWhiteSpace($GoogleClientId) -and -not [string]::IsNullOrWhiteSpace($env:NEXT_PUBLIC_GOOGLE_CLIENT_ID)) {
    $GoogleClientId = $env:NEXT_PUBLIC_GOOGLE_CLIENT_ID.Trim()
}
if ([string]::IsNullOrWhiteSpace($GoogleClientId)) {
    try {
        $pubCfg = Invoke-RestMethod -Uri 'https://star-ca.vercel.app/api/auth/public-config' -TimeoutSec 5
        if ($pubCfg -and -not [string]::IsNullOrWhiteSpace($pubCfg.google_client_id)) {
            $GoogleClientId = $pubCfg.google_client_id.Trim()
        }
    } catch {
        # Best-effort: start-local-backend.ps1 also resolves GOOGLE_CLIENT_ID at launch
    }
}
if (-not [string]::IsNullOrWhiteSpace($GoogleClientId) -and (Test-Path -LiteralPath $EnvLocalPath)) {
    $existingEnv = Get-Content -LiteralPath $EnvLocalPath -ErrorAction SilentlyContinue
    if (-not ($existingEnv | Where-Object { $_ -match '^\s*GOOGLE_CLIENT_ID\s*=' })) {
        Add-Content -LiteralPath $EnvLocalPath -Value "GOOGLE_CLIENT_ID=$GoogleClientId" -Encoding Ascii
        Write-Host '      Saved GOOGLE_CLIENT_ID for Vercel web Google Login' -ForegroundColor Green
    }
}

# Generate one-click background start & stop scripts in InstallRoot
$QuickStart = Join-Path $InstallRoot 'start-star-backend.ps1'
@"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$InstallRoot\start-local-backend.ps1" -Port $Port -GenerateDevKeys -Background
"@ | Set-Content -LiteralPath $QuickStart -Encoding Ascii

$QuickStop = Join-Path $InstallRoot 'stop-star-backend.ps1'
@"
`$pidFile = "$InstallRoot\.star-local\star-api-rest.pid"
if (Test-Path -LiteralPath `$pidFile) {
    `$pidVal = (Get-Content -LiteralPath `$pidFile | Select-Object -First 1).Trim()
    if (`$pidVal -match '^\d+$') {
        Stop-Process -Id ([int]`$pidVal) -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped Star local backend (PID: `$pidVal)." -ForegroundColor Green
    }
    Remove-Item -LiteralPath `$pidFile -Force -ErrorAction SilentlyContinue
} else {
    Write-Host 'No running Star local backend PID file found.' -ForegroundColor Yellow
}
"@ | Set-Content -LiteralPath $QuickStop -Encoding Ascii

# Register per-user star-local:// protocol so web UI Launch Modal can wake local backend in background
try {
    $ProtoKey = 'HKCU:\Software\Classes\star-local'
    New-Item -Path $ProtoKey -Force | Out-Null
    Set-ItemProperty -Path $ProtoKey -Name '(default)' -Value 'URL:Star Local Backend Protocol'
    Set-ItemProperty -Path $ProtoKey -Name 'URL Protocol' -Value ''
    $CmdKey = Join-Path $ProtoKey 'shell\open\command'
    New-Item -Path $CmdKey -Force | Out-Null
    $LaunchTarget = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$InstallRoot\start-local-backend.ps1`" -Port $Port -GenerateDevKeys -Background"
    Set-ItemProperty -Path $CmdKey -Name '(default)' -Value $LaunchTarget
    Write-Host '      Registered star-local:// protocol (supports one-click background wake from web UI)' -ForegroundColor Green
} catch {
    Write-Host '      WARN: star-local:// protocol registration failed; use start-star-backend.ps1 manually.' -ForegroundColor Yellow
}

Write-Host "[4/5] Generated launcher scripts:" -ForegroundColor Green
Write-Host "      Start (background): $QuickStart" -ForegroundColor Gray
Write-Host "      Stop              : $QuickStop" -ForegroundColor Gray
Write-Host "[5/5] Installation complete! Connect Star UI to http://127.0.0.1:$Port" -ForegroundColor Cyan

if (-not $SkipStart) {
    $StartScript = Join-Path $InstallRoot 'start-local-backend.ps1'
    if ($Foreground) {
        Write-Host "Starting local backend in foreground on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $StartScript -Port $Port -GenerateDevKeys
    } else {
        Write-Host "Auto-starting local backend in background on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $StartScript -Port $Port -GenerateDevKeys -Background
    }
}
