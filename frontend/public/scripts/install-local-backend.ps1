# Star Local Backend One-Command Installer (Windows PowerShell 5.1 & PowerShell 7+ compatible, ASCII / no BOM)
# Supports selecting target drive, downloading GitHub Release package (with source-build fallback),
# configuring DATABASE_URL and dev JWT keys, and auto-starting star-api-rest in the background.
param(
    [string]$InstallDrive = $env:STAR_INSTALL_DRIVE,
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,
    [int]$Port = 8081,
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
    $DatabaseUrl = Read-Host 'Enter PostgreSQL DATABASE_URL (e.g. postgres://user:pass@host/db)'
}
if (-not [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    "DATABASE_URL=$DatabaseUrl" | Set-Content -LiteralPath $EnvLocalPath -Encoding Ascii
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
