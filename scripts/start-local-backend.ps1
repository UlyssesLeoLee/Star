param(
    [switch]$Pull,
    [int]$Port = 8081,
    [string]$BindHost = '127.0.0.1',
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,
    [switch]$GenerateDevKeys
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$MaybeRepoRoot = Split-Path -Parent $ScriptDir
$PrebuiltCandidates = @(
    (Join-Path $ScriptDir 'star-api-rest.exe'),
    (Join-Path $MaybeRepoRoot 'star-api-rest.exe')
)
$PrebuiltBinary = $PrebuiltCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
$RepoRoot = if (Test-Path -LiteralPath (Join-Path $MaybeRepoRoot 'Cargo.toml')) { $MaybeRepoRoot } else { $ScriptDir }
Set-Location $RepoRoot

Write-Host ''
Write-Host '==== Star Local Backend Launcher ====' -ForegroundColor Cyan
Write-Host "Root      : $RepoRoot"
Write-Host "Bind      : ${BindHost}:${Port}"
if ($PrebuiltBinary) {
    Write-Host "Mode      : Prebuilt Release Binary ($PrebuiltBinary)"
} else {
    Write-Host 'Mode      : Source Build (cargo run)'
}
Write-Host ''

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

# Load local .env / .env.local if DATABASE_URL is not already in environment (never print values)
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
        Write-Host 'WARN: GOOGLE_CLIENT_ID 未配置，本地后端的 Google 登录端点将返回 503。' -ForegroundColor Yellow
    }
}

$LocalJwtDir = Join-Path $RepoRoot '.star-local\jwt'
$PrivPath = Join-Path $LocalJwtDir 'private.pem'
$PubPath = Join-Path $LocalJwtDir 'public.pem'

if ([string]::IsNullOrWhiteSpace($env:JWT_PRIVATE_KEY_PEM) -and $GenerateDevKeys) {
    $OpenSsl = Get-Command openssl -ErrorAction SilentlyContinue
    if (-not $OpenSsl) {
        Write-Host 'ERROR: openssl is required for -GenerateDevKeys.' -ForegroundColor Red
        exit 1
    }
    New-Item -ItemType Directory -Path $LocalJwtDir -Force | Out-Null
    if (-not (Test-Path -LiteralPath $PrivPath) -or -not (Test-Path -LiteralPath $PubPath)) {
        $PrevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & $OpenSsl.Source genrsa -out $PrivPath 2048 *> $null
        if ($LASTEXITCODE -eq 0) {
            & $OpenSsl.Source rsa -in $PrivPath -pubout -out $PubPath *> $null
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
Write-Host "[3/4] Starting star-api-rest on http://${BindHost}:${Port} ..." -ForegroundColor Cyan
Write-Host '      Press Ctrl+C to stop. In Star UI (Login / Settings), select "本地后端".' -ForegroundColor Gray
Write-Host ''

if ($PrebuiltBinary) {
    & $PrebuiltBinary
} else {
    & $CargoCmd.Source run --manifest-path (Join-Path $RepoRoot 'Cargo.toml') -p star-api-rest --bin star-api-rest
}
exit $LASTEXITCODE
