#!/usr/bin/env pwsh
# tools/star-flash-mock/scripts/run-frontend-gates.ps1
# Star Mock Project — Windows/Cross-Platform Consolidated Regression Entry Point
# Runs:
#   1. Star Mock Project fixture & oracle checks (regression-test-math.sh + regression-test-requirements.sh)
#   2. V-Model coverage gate helper unit tests (scripts/test/__tests__/coverage_gate_helpers.test.mjs)
#   3. Consolidated Frontend Requirements / Canvas / Interop / Security / QA Vitest suites (22 files)
#   4. Real-Chromium Playwright isolated mock-mode gates (UAT_MOCK=1):
#      - npm run test:e2e:canvas-gate       (e2e/canvas-interaction-gate.spec.ts)
#      - npm run test:e2e:integration-gate  (e2e/cross-module-collaboration-gate.spec.ts)
#      - npm run test:st:requirements       (e2e/system-requirements-acceptance.spec.ts)

[CmdletBinding()]
param(
  [switch]$E2eOnly,
  [switch]$SkipE2e
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$FrontendDir = Join-Path $RepoRoot "frontend"

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][scriptblock]$Action
  )
  Write-Host "`n>>> $Label" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Step failed ($LASTEXITCODE): $Label"
  }
}

Write-Host "=============================================" -ForegroundColor Green
Write-Host "Star Mock Project — Consolidated Regression Gates (PowerShell)" -ForegroundColor Green
Write-Host "  RepoRoot: $RepoRoot"
Write-Host "=============================================" -ForegroundColor Green

if (-not $E2eOnly) {
  Invoke-Checked "[1/4] Mock Project Fixtures & Oracles (math + requirements-e2e)" {
    $wslRoot = [regex]::Replace(($RepoRoot -replace '\\', '/'), '^([A-Za-z]):', { param($m) "/mnt/$($m.Groups[1].Value.ToLower())" })
    if (Get-Command wsl -ErrorAction SilentlyContinue) {
      wsl bash -lc "cd '$wslRoot' && bash tools/star-flash-mock/scripts/regression-test-math.sh && bash tools/star-flash-mock/scripts/regression-test-requirements.sh"
    } elseif (Get-Command bash -ErrorAction SilentlyContinue) {
      bash -lc "cd '$RepoRoot' && bash tools/star-flash-mock/scripts/regression-test-math.sh && bash tools/star-flash-mock/scripts/regression-test-requirements.sh"
    } else {
      throw "Neither wsl nor bash found to run star-flash-mock shell validators."
    }
  }

  Invoke-Checked "[2/4] V-Model Coverage Gate Helper Unit Tests" {
    Push-Location $RepoRoot
    try {
      node --test scripts/test/__tests__/coverage_gate_helpers.test.mjs
    } finally {
      Pop-Location
    }
  }

  Invoke-Checked "[3/4] Consolidated Frontend Requirements / Canvas / Interop / Security / QA Vitest Sweep" {
    Push-Location $FrontendDir
    try {
      npx vitest run `
        starCrossModuleIntegration canvasQualityGuards crossModuleCollaboration.math `
        executionContract commercialSecurity tenantIsolationAndLocks `
        starLangGraphOrchestrator issueToPrPipeline nodeAdapters `
        vectorRagEngine starQl globalSearch officeAndA2a `
        desktopBridgeAndSystemOps deliveryStore computerUse `
        githubBridge CommandBar AppHeader `
        src/lib/regression/__tests__/regression.test.ts `
        src/app/api/regression-project/__tests__/regressionApi.test.ts
    } finally {
      Pop-Location
    }
  }
}

if (-not $SkipE2e) {
  Invoke-Checked "[4a/4] Real-Chromium Canvas Interaction Gate (port 3121)" {
    Push-Location $FrontendDir
    try {
      npm run test:e2e:canvas-gate
    } finally {
      Pop-Location
    }
  }

  Invoke-Checked "[4b/4] Real-Chromium Cross-Module Collaboration Gate (port 3122)" {
    Push-Location $FrontendDir
    try {
      npm run test:e2e:integration-gate
    } finally {
      Pop-Location
    }
  }

  Invoke-Checked "[4c/4] Real-Chromium System Requirements Acceptance ST-01..ST-07 (port 3123)" {
    Push-Location $FrontendDir
    try {
      npm run test:st:requirements
    } finally {
      Pop-Location
    }
  }
}

Write-Host "`n=============================================" -ForegroundColor Green
Write-Host "  ALL CONSOLIDATED MOCK REGRESSION GATES PASSED" -ForegroundColor Green
Write-Host "=============================================" -ForegroundColor Green
