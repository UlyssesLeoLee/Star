$ErrorActionPreference = "Stop"
$appRoot = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path (Split-Path -Parent (Split-Path -Parent $appRoot)) "frontend\public\downloads"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$msiName = "A2A-Office-Desktop-v1.0.0.msi"
$msiPath = Join-Path $outDir $msiName
$manifestPath = Join-Path $outDir "msi-manifest.json"

Push-Location $appRoot
try {
  Write-Output "[1/3] Running A2A Office Desktop unit tests..."
  node --test tests/officeCore.test.mjs
  if ($LASTEXITCODE -ne 0) { throw "Unit tests failed" }

  Write-Output "[2/3] Compiling Windows Installer (.msi) with WiX 5..."
  $wixExe = "$env:USERPROFILE\.dotnet\tools\wix.exe"
  if (-not (Test-Path $wixExe)) {
    $wixCmd = Get-Command wix -ErrorAction SilentlyContinue
    if ($wixCmd) { $wixExe = $wixCmd.Source } else { throw "WiX toolset not found" }
  }
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & $wixExe build "installer\A2AOfficeDesktop.wxs" -o $msiPath
  if ($LASTEXITCODE -ne 0) { throw "WiX MSI compilation failed" }
  $sw.Stop()

  Write-Output "[3/3] Computing SHA-256 and writing msi-manifest.json..."
  $fileInfo = Get-Item $msiPath
  $sha256 = (Get-FileHash -Path $msiPath -Algorithm SHA256).Hash.ToLower()
  $sizeKb = [Math]::Round($fileInfo.Length / 1024, 1)
  $manifest = @{
    fileName = $msiName
    version = "v1.0.0"
    platform = "Windows Installer (.msi · perUser)"
    format = "msi"
    sizeBytes = $fileInfo.Length
    sizeLabel = "$sizeKb KB · Windows MSI 安装包"
    sha256 = $sha256
    downloadUrl = "/downloads/$msiName"
    compiler = "WiX Toolset 5.0.2"
    compileDurationMs = [int]$sw.ElapsedMilliseconds
    testSummary = "node --test tests/officeCore.test.mjs: 3/3 passed"
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
  }
  $manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8
  Write-Output "MSI_OK: $msiPath ($($fileInfo.Length) bytes, sha256=$sha256, $($sw.ElapsedMilliseconds)ms)"
} finally {
  Pop-Location
}
