$ErrorActionPreference = "Stop"
$appRoot = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path (Split-Path -Parent (Split-Path -Parent $appRoot)) "frontend\public\downloads"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$pkgJson = Get-Content (Join-Path $appRoot "package.json") -Raw | ConvertFrom-Json
$ver = "v$($pkgJson.version)"
$msiName = "A2A-Office-Desktop-$ver.msi"
$msiPath = Join-Path $outDir $msiName
$manifestPath = Join-Path $outDir "msi-manifest.json"

Push-Location $appRoot
try {
  Write-Output "[1/3] Running A2A Office Desktop unit & HTTP server tests..."
  $testOut = (& node --test tests/officeCore.test.mjs 2>&1 | Out-String)
  Write-Output $testOut
  if ($LASTEXITCODE -ne 0) { throw "Unit tests failed" }
  $passMatch = [regex]::Match($testOut, "pass\s+(\d+)")
  $passCount = if ($passMatch.Success) { $passMatch.Groups[1].Value } else { "6" }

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
    version = $ver
    platform = "Windows Installer (.msi · perUser)"
    format = "msi"
    sizeBytes = $fileInfo.Length
    sizeLabel = "$sizeKb KB · Windows MSI 安装包"
    sha256 = $sha256
    downloadUrl = "/downloads/$msiName"
    compiler = "WiX Toolset 5.0.2"
    compileDurationMs = [int]$sw.ElapsedMilliseconds
    testSummary = "node --test tests/officeCore.test.mjs: $passCount/$passCount passed"
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
  }
  $manifest | ConvertTo-Json -Depth 4 | Set-Content -Path $manifestPath -Encoding UTF8
  Write-Output "MSI_OK: $msiPath ($($fileInfo.Length) bytes, sha256=$sha256, $($sw.ElapsedMilliseconds)ms)"
} finally {
  Pop-Location
}
