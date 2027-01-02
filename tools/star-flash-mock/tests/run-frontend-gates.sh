#!/usr/bin/env bash
# tests/run-frontend-gates.sh — Star Mock Project 前端全链路回归门禁一键入口
# Author: Ulysses（一人公司 12 角色 per DEC-008）
# 触发: "这些测试都应该汇总进mock项目，用于后续回归测试"
#
# 汇总 3 层真实前端回归门禁 (全部使用隔离 UAT_MOCK=1 沙盒端口，不污染生产):
#   1. Mock 夹具 + ACI 契约 + 独立 Oracle (scripts/regression-test-requirements.sh + regression-test-math.sh)
#   2. 前端 Vitest 21+ 要件/画布/结合/安全/QA 回归套件 + V-model helper 单元测试
#   3. 真实 Chromium Playwright 门禁 (隔离端口 3121 / 3122 / 3123):
#      - npm run test:e2e:canvas-gate       (e2e/canvas-interaction-gate.spec.ts)
#      - npm run test:e2e:integration-gate  (e2e/cross-module-collaboration-gate.spec.ts)
#      - npm run test:st:requirements       (e2e/system-requirements-acceptance.spec.ts)
#
# 用法:
#   bash tools/star-flash-mock/tests/run-frontend-gates.sh            # 全部运行
#   bash tools/star-flash-mock/tests/run-frontend-gates.sh --e2e-only # 仅跑 3 个真实浏览器门禁

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
MOCK_ROOT="$REPO_ROOT/tools/star-flash-mock"
FRONTEND_DIR="$REPO_ROOT/frontend"
E2E_ONLY=0

for arg in "$@"; do
    case "$arg" in
        --e2e-only) E2E_ONLY=1 ;;
        *)
            echo "Unknown flag: $arg" >&2
            exit 2
            ;;
    esac
done

echo "============================================="
echo "Star Mock Project — Consolidated Frontend Regression Gates"
echo "  REPO_ROOT: $REPO_ROOT"
echo "  Mode:      $([ "$E2E_ONLY" -eq 1 ] && echo 'E2E-only' || echo 'Full (Mock Oracle + Vitest + Real-Chromium Playwright)')"
echo "  Started:   $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
echo "============================================="
echo ""

if [ "$E2E_ONLY" -eq 0 ]; then
    echo "--- [1/4] Mock Fixtures & Independent Oracles (math + requirements-e2e) ---"
    bash "$MOCK_ROOT/scripts/regression-test-math.sh"
    bash "$MOCK_ROOT/scripts/regression-test-requirements.sh"
    echo ""

    echo "--- [2/4] V-Model Coverage Gate Helper Unit Tests ---"
    node --test "$REPO_ROOT/scripts/test/__tests__/coverage_gate_helpers.test.mjs"
    echo ""

    echo "--- [3/4] Frontend Consolidated Requirements / Canvas / Interop / Security / QA Vitest Sweep ---"
    (
        cd "$FRONTEND_DIR"
        npx vitest run \
            starCrossModuleIntegration canvasQualityGuards crossModuleCollaboration.math \
            executionContract commercialSecurity tenantIsolationAndLocks \
            starLangGraphOrchestrator issueToPrPipeline nodeAdapters \
            vectorRagEngine starQl globalSearch officeAndA2a \
            desktopBridgeAndSystemOps deliveryStore computerUse \
            githubBridge CommandBar AppHeader \
            src/lib/regression/__tests__/regression.test.ts \
            src/app/api/regression-project/__tests__/regressionApi.test.ts
    )
    echo ""
fi

echo "--- [4/4] Real-Chromium Playwright Consolidated Gates (UAT_MOCK=1) ---"
(
    cd "$FRONTEND_DIR"
    echo ">>> Gate A: Canvas Interaction Gate (port 3121)"
    npm run test:e2e:canvas-gate
    echo ""
    echo ">>> Gate B: Cross-Module Collaboration Gate (port 3122)"
    npm run test:e2e:integration-gate
    echo ""
    echo ">>> Gate C: System Requirements Acceptance ST-01..ST-07 (port 3123)"
    npm run test:st:requirements
)

echo ""
echo "============================================="
echo "  Star Mock Project Consolidated Frontend Regression Gates PASSED"
echo "  Finished: $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
echo "============================================="
