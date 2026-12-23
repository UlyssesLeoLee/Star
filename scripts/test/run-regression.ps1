[CmdletBinding()]
param(
  [switch]$SkipE2E,
  [switch]$SkipRust,
  [switch]$WithLlvmCov,
  [switch]$RequireRust,
  [ValidateRange(1, 65535)]
  [int]$Port = 3119,
  [ValidateRange(0, 100)]
  [double]$Threshold = 95,
  [string]$ReportOut = ""
)

$ErrorActionPreference = "Stop"
$runnerScript = Join-Path $PSScriptRoot "run_v_model_coverage.mjs"
if (-not (Test-Path -LiteralPath $runnerScript)) {
  Write-Error "Missing coverage runner script: $runnerScript"
  exit 2
}

$nodeArgs = @($runnerScript, "--port=$Port", "--threshold=$Threshold")
if ($SkipE2E) { $nodeArgs += "--skip-e2e" }
if ($SkipRust) { $nodeArgs += "--skip-rust" }
if ($WithLlvmCov) { $nodeArgs += "--with-llvm-cov" }
if ($RequireRust) { $nodeArgs += "--require-rust" }
if (-not [string]::IsNullOrWhiteSpace($ReportOut)) {
  $nodeArgs += "--report-out=$ReportOut"
}

& node @nodeArgs
exit $LASTEXITCODE
