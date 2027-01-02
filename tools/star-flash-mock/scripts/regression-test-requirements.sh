#!/usr/bin/env bash
# scripts/regression-test-requirements.sh — Star Mock Project 全要件/画布/结合/安全综合回归
# Author: Ulysses（一人公司 12 角色 per DEC-008）
# 触发: "这些测试都应该汇总进mock项目，用于后续回归测试"
# 覆盖 4 族 × 5 case = 20 份确定性 fixture (mock_data/requirements-e2e/):
#   1. canvas-interaction       — FR-BENCH-001..004 (多端口拖拽、letterbox 文字对齐、coords、窄屏工具栏、reload 持久化)
#   2. cross-module-integration — IT-01..IT-08 (ProjectSwitcher、EventBus、LangGraph+RAG、Git-Worktree、数学不变量)
#   3. system-requirements      — ST-01..ST-07 / FR-BENCH-005..019 (Cmd+K STAR-QL、Office+Delivery、Agents+Inbox、Git+Runtime、窄屏+三语)
#   4. security-multitenant     — NFR-SEC / ST-06 (8 API fail-closed 401、伪造 JWT、同租户 409、跨租户 200、CAS 409 + 安全头)
#
# 模式:
#   默认离线确定性模式: 验证 20 fixture JSON / 0 secret / .aci.json 契约 / 独立数学与逻辑 oracle / 前端目标 spec 实存 + 回归入口接线
#   可选实测模式:
#     STAR_MOCK_RUN_LIVE_VITEST=1  — 额外执行前端 20+ 专项 Vitest 套件
#     STAR_MOCK_RUN_LIVE_E2E=1     — 额外执行 3 套真实 Chromium Playwright 门禁 (UAT_MOCK=1)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
MOCK_ROOT="$REPO_ROOT/tools/star-flash-mock"
REQ_DATA="$MOCK_ROOT/mock_data/requirements-e2e"
LIB_WIN="$(cygpath -w "$MOCK_ROOT/scripts/_lib_validate.py" 2>/dev/null || echo "$MOCK_ROOT/scripts/_lib_validate.py")"
REQ_DATA_WIN="$(cygpath -w "$REQ_DATA" 2>/dev/null || echo "$REQ_DATA")"
REPO_ROOT_WIN="$(cygpath -w "$REPO_ROOT" 2>/dev/null || echo "$REPO_ROOT")"
PYTHON_CMD="${PYTHON:-python3}"

TMPDIR_LOCAL="${TMPDIR:-${TMP:-${TEMP:-/tmp}}}"
TMPDIR_LOCAL="$(mkdir -p "$TMPDIR_LOCAL" 2>/dev/null && cd "$TMPDIR_LOCAL" && pwd || echo /tmp)"
VAL_OUT="$TMPDIR_LOCAL/req_validate.out"
VAL_ERR="$TMPDIR_LOCAL/req_validate.err"

echo "==== Star Mock Project 全要件/画布/结合/安全综合回归 (requirements-e2e) ===="
echo "REQ_DATA: $REQ_DATA"

# ===== 1. 目录与数量检查 (守门 #11 缺标显式列) =====
if [ ! -d "$REQ_DATA" ]; then
    echo "  [FAIL] mock_data/requirements-e2e/ 缺失"
    exit 1
fi

total_count=$(find "$REQ_DATA" -name "*.json" 2>/dev/null | wc -l)
echo "  requirements-e2e fixtures: $total_count"
if [ "$total_count" -lt 20 ]; then
    echo "  [FAIL] requirements-e2e fixture 数量 < 20 (4 族 × 5 case), 缺标"
    exit 1
fi

for family in canvas-interaction cross-module-integration system-requirements security-multitenant; do
    fc=$(find "$REQ_DATA/$family" -name "*.json" 2>/dev/null | wc -l)
    if [ "$fc" -ge 5 ]; then
        echo "  [OK] requirements-e2e/$family: $fc fixtures (>= 5)"
    else
        echo "  [FAIL] requirements-e2e/$family: $fc fixtures (< 5, 缺标)"
        exit 1
    fi
done

# ===== 2. JSON 合法性与守门 #5 0 secret 扫描 =====
echo ""
echo "--- 1. JSON 语法与守门 #5 无 secret 检查 ---"
"$PYTHON_CMD" "$LIB_WIN" validate-json "$REQ_DATA_WIN"
"$PYTHON_CMD" "$LIB_WIN" scan-secret "$REQ_DATA_WIN"
"$PYTHON_CMD" "$LIB_WIN" count-classes "$REQ_DATA_WIN"

# ===== 3. ACI 契约 + 独立 Oracle 重算 + 目标测试 Spec 实存检查 =====
echo ""
echo "--- 2. ACI 契约 + 独立 Oracle + 前端目标 Spec 实存校验 (validate-requirements) ---"
if "$PYTHON_CMD" "$LIB_WIN" validate-requirements "$REQ_DATA_WIN" --repo-root "$REPO_ROOT_WIN" >"$VAL_OUT" 2>"$VAL_ERR"; then
    grep -E "^TOTAL=|^FAILURES=" "$VAL_OUT"
    echo "  [OK] 全部 20 份要件回归 fixture 的 ACI 契约、独立 oracle 与前端 spec 路径一致"
else
    grep -E "^TOTAL=|^FAILURES=" "$VAL_OUT" || true
    cat "$VAL_ERR"
    echo "  [FAIL] requirements-e2e 校验失败"
    exit 1
fi

# ===== 4. 回归入口接线核验 (package.json + V-model CORE_REGRESSION_E2E_SPECS + /qa baseline) =====
echo ""
echo "--- 3. 回归入口接线核验 ---"
PKG_JSON="$REPO_ROOT/frontend/package.json"
GATE_HELPER="$REPO_ROOT/scripts/test/coverage_gate_helpers.mjs"
QA_FIXTURE="$REPO_ROOT/frontend/src/lib/regression/fixtureProject.ts"

for script_key in "test:e2e:canvas-gate" "test:e2e:integration-gate" "test:st:requirements"; do
    if grep -q "\"$script_key\"" "$PKG_JSON"; then
        echo "  [OK] frontend/package.json 已注册 $script_key"
    else
        echo "  [FAIL] frontend/package.json 缺少 $script_key"
        exit 1
    fi
done

for spec_name in "e2e/canvas-interaction-gate.spec.ts" "e2e/cross-module-collaboration-gate.spec.ts" "e2e/system-requirements-acceptance.spec.ts"; do
    if grep -q "$spec_name" "$GATE_HELPER"; then
        echo "  [OK] coverage_gate_helpers.mjs CORE_REGRESSION_E2E_SPECS 已收录 $spec_name"
    else
        echo "  [FAIL] coverage_gate_helpers.mjs 缺少 $spec_name"
        exit 1
    fi
    if grep -q "frontend/$spec_name" "$QA_FIXTURE"; then
        echo "  [OK] /qa fixtureProject.ts 已收录 frontend/$spec_name"
    else
        echo "  [FAIL] /qa fixtureProject.ts 缺少 frontend/$spec_name"
        exit 1
    fi
done

# ===== 5. 可选实测执行 (本地全量回归开启) =====
if [ "${STAR_MOCK_RUN_LIVE_VITEST:-0}" = "1" ]; then
    echo ""
    echo "--- 4a. 执行前端专项 Vitest 套件 (STAR_MOCK_RUN_LIVE_VITEST=1) ---"
    (
        cd "$REPO_ROOT/frontend"
        npx vitest run \
            starCrossModuleIntegration canvasQualityGuards crossModuleCollaboration.math \
            executionContract commercialSecurity tenantIsolationAndLocks \
            starLangGraphOrchestrator issueToPrPipeline nodeAdapters \
            vectorRagEngine starQl globalSearch officeAndA2a \
            desktopBridgeAndSystemOps deliveryStore computerUse \
            githubBridge CommandBar AppHeader regression
    )
fi

if [ "${STAR_MOCK_RUN_LIVE_E2E:-0}" = "1" ]; then
    echo ""
    echo "--- 4b. 执行真实 Chromium Playwright 门禁 (STAR_MOCK_RUN_LIVE_E2E=1) ---"
    bash "$MOCK_ROOT/tests/run-frontend-gates.sh" --e2e-only
fi

echo ""
echo "==== regression-test-requirements PASSED ===="
