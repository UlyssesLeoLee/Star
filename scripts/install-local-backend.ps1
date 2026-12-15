<#
.SYNOPSIS
  Star Local Backend One-Command Installer (Windows PowerShell)
  Supports selecting target installation drive, downloading GitHub Release startup package
  (with source-build fallback), configuring DATABASE_URL & dev JWT keys, and launching star-api-rest.
#>
param(
    [string]$InstallDrive = $env:STAR_INSTALL_DRIVE,
    [string]$DatabaseUrl = $env:DATABASE_URL,
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,
    [int]$Port = 8081,
    [switch]$SkipStart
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
        throw '未检测到可用的本地文件系统磁盘。'
    }

    Write-Host ''
    Write-Host '==== 可用安装磁盘列表 ====' -ForegroundColor Cyan
    foreach ($d in $drives) {
        $freeGb = [math]::Round($d.Free / 1GB, 2)
        $usedGb = [math]::Round($d.Used / 1GB, 2)
        Write-Host ("  [{0}:]  可用空间: {1,8:N2} GB  (已用: {2,8:N2} GB)" -f $d.Name, $freeGb, $usedGb)
    }
    Write-Host ''

    $chosen = Format-DriveLetter -Raw $RequestedDrive
    if ([string]::IsNullOrWhiteSpace($chosen)) {
        $defaultDrive = if ($drives | Where-Object { $_.Name -eq 'D' }) { 'D' } else { $drives[0].Name }
        $answer = Read-Host "请选择要安装的硬盘盘符 (例如 D，直接回车默认 ${defaultDrive})"
        $chosen = if ([string]::IsNullOrWhiteSpace($answer)) { $defaultDrive } else { Format-DriveLetter -Raw $answer }
    }

    $matched = $drives | Where-Object { $_.Name -eq $chosen } | Select-Object -First 1
    if (-not $matched) {
        throw "无效的盘符: '${chosen}:'。请从上方可用磁盘列表中选择。"
    }
    if ($matched.Free -lt 512MB) {
        throw "所选磁盘 ${chosen}: 可用空间不足 512 MB，请更换其他磁盘。"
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
Write-Host '   Star 本地后端一键安装向导 (star-api-rest)          ' -ForegroundColor Cyan
Write-Host '======================================================' -ForegroundColor Cyan

$DriveLetter = Select-InstallDrive -RequestedDrive $InstallDrive
$InstallRoot = "${DriveLetter}:\StarBackend"
$TempDir = Join-Path $InstallRoot '.tmp'
New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

# Keep temp/cargo artifacts on the chosen drive so C: is not filled
$env:TEMP = $TempDir
$env:TMP = $TempDir

Write-Host "[1/5] 安装目标目录: $InstallRoot" -ForegroundColor Green

# Try fetching latest GitHub Release windows-x86_64 startup package first
$RepoApi = 'https://api.github.com/repos/UlyssesLeoLee/Star/releases/latest'
$InstalledBinary = $false
try {
    Write-Host '[2/5] 检查 GitHub Release 最新服务端启动包...' -ForegroundColor Cyan
    $release = Invoke-RestMethod -Uri $RepoApi -Headers @{ 'User-Agent' = 'Star-Installer' } -TimeoutSec 15
    $zipAsset = $release.assets | Where-Object { $_.name -match '^star-local-server-.*-windows-x86_64\.zip$' } | Select-Object -First 1
    if ($zipAsset) {
        $zipPath = Join-Path $TempDir $zipAsset.name
        Write-Host "      正在下载 $($zipAsset.name)..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zipPath -UseBasicParsing -TimeoutSec 120
        Expand-Archive -Path $zipPath -DestinationPath $TempDir -Force
        $extracted = Get-ChildItem -Path $TempDir -Recurse -Filter 'star-api-rest.exe' | Select-Object -First 1
        if ($extracted) {
            Copy-Item -Path (Join-Path $extracted.DirectoryName '*') -Destination $InstallRoot -Recurse -Force
            $InstalledBinary = $true
            Write-Host "      已成功解压预编译启动包至 $InstallRoot" -ForegroundColor Green
        }
    }
} catch {
    Write-Host '      暂未获取到已发布的 Windows 启动包，将自动切换为源码编译安装。' -ForegroundColor Yellow
}

if (-not $InstalledBinary) {
    Write-Host '[2/5] 源码编译安装模式 (GitHub -> 本地编译)...' -ForegroundColor Cyan
    $RepoDir = Join-Path $InstallRoot 'repo'
    $GitCmd = Get-Command git -ErrorAction SilentlyContinue
    if (-not $GitCmd) {
        throw '未检测到 git，请先安装 Git for Windows (https://git-scm.com/)。'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $RepoDir '.git'))) {
        Write-Host "      正在克隆仓库至 $RepoDir ..." -ForegroundColor Cyan
        $rc = Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('clone', '--depth', '1', '--branch', 'main', 'https://github.com/UlyssesLeoLee/Star.git', $RepoDir)
        if ($rc -ne 0) { throw 'git clone 失败，请检查网络连接。' }
    } else {
        Write-Host "      正在更新仓库 $RepoDir ..." -ForegroundColor Cyan
        $rc = Invoke-NativeSafe -Exe $GitCmd.Source -ArgList @('-C', $RepoDir, 'pull', '--ff-only')
        if ($rc -ne 0) { throw 'git pull 失败，请检查仓库状态。' }
    }

    $CargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
    if (-not $CargoCmd) {
        throw '未检测到 Rust cargo，请先安装 Rustup (https://rustup.rs/) 后重试。'
    }
    $env:CARGO_HOME = Join-Path $InstallRoot 'cargo-home'
    $env:CARGO_TARGET_DIR = Join-Path $InstallRoot 'cargo-target'
    Write-Host "      正在编译 star-api-rest (输出缓存: $($env:CARGO_TARGET_DIR))..." -ForegroundColor Cyan
    $rc = Invoke-NativeSafe -Exe $CargoCmd.Source -ArgList @('build', '--release', '--manifest-path', (Join-Path $RepoDir 'Cargo.toml'), '-p', 'star-api-rest', '--bin', 'star-api-rest')
    if ($rc -ne 0) { throw 'cargo build 失败。' }

    Copy-Item -Path (Join-Path $env:CARGO_TARGET_DIR 'release\star-api-rest.exe') -Destination (Join-Path $InstallRoot 'star-api-rest.exe') -Force
    Copy-Item -Path (Join-Path $RepoDir 'scripts\start-local-backend.ps1') -Destination (Join-Path $InstallRoot 'start-local-backend.ps1') -Force
    Write-Host "      已编译并安装 star-api-rest.exe 至 $InstallRoot" -ForegroundColor Green
}

# Configure .env.local if DATABASE_URL provided or missing
$EnvLocalPath = Join-Path $InstallRoot '.env.local'
if (-not (Test-Path -LiteralPath $EnvLocalPath) -and [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    Write-Host '[3/5] 配置数据库连接 (DATABASE_URL)...' -ForegroundColor Cyan
    $DatabaseUrl = Read-Host '请输入 PostgreSQL DATABASE_URL (如 postgres://user:pass@host/db)'
}
if (-not [string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    "DATABASE_URL=$DatabaseUrl" | Set-Content -LiteralPath $EnvLocalPath -Encoding UTF8
    Write-Host "      已保存配置至 $EnvLocalPath" -ForegroundColor Green
} elseif (Test-Path -LiteralPath $EnvLocalPath) {
    Write-Host "[3/5] 复用已有配置文件 $EnvLocalPath" -ForegroundColor Green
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
        Add-Content -LiteralPath $EnvLocalPath -Value "GOOGLE_CLIENT_ID=$GoogleClientId" -Encoding UTF8
        Write-Host '      已写入 GOOGLE_CLIENT_ID（用于对接 Vercel 网页端 Google 登录）' -ForegroundColor Green
    }
}

# Generate one-click launcher shortcut in InstallRoot
$QuickLaunch = Join-Path $InstallRoot '启动Star本地后端.ps1'
@"
powershell -ExecutionPolicy Bypass -File "$InstallRoot\start-local-backend.ps1" -Port $Port -GenerateDevKeys
"@ | Set-Content -LiteralPath $QuickLaunch -Encoding UTF8

# Register per-user star-local:// protocol so web UI Launch Modal can wake local backend
try {
    $ProtoKey = 'HKCU:\Software\Classes\star-local'
    New-Item -Path $ProtoKey -Force | Out-Null
    Set-ItemProperty -Path $ProtoKey -Name '(default)' -Value 'URL:Star Local Backend Protocol'
    Set-ItemProperty -Path $ProtoKey -Name 'URL Protocol' -Value ''
    $CmdKey = Join-Path $ProtoKey 'shell\open\command'
    New-Item -Path $CmdKey -Force | Out-Null
    $LaunchTarget = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$InstallRoot\start-local-backend.ps1`" -Port $Port -GenerateDevKeys"
    Set-ItemProperty -Path $CmdKey -Name '(default)' -Value $LaunchTarget
    Write-Host '      已注册 star-local:// 协议（支持网页端一键唤醒本地后端）' -ForegroundColor Green
} catch {
    Write-Host '      WARN: star-local:// 协议注册失败，仍可通过启动脚本手动启动。' -ForegroundColor Yellow
}

Write-Host "[4/5] 已生成一键启动脚本: $QuickLaunch" -ForegroundColor Green
Write-Host "[5/5] 安装完成！可在 Star 设置 -> 开发者 -> 后端连接（云端/本地）选择 http://127.0.0.1:$Port" -ForegroundColor Cyan

if (-not $SkipStart) {
    Write-Host "正在启动本地后端 http://127.0.0.1:$Port ..." -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File (Join-Path $InstallRoot 'start-local-backend.ps1') -Port $Port -GenerateDevKeys
}
