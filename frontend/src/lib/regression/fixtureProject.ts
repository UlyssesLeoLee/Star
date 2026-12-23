// SPDX-License-Identifier: MIT OR Apache-2.0
// Isolated Regression Testing Project specification, synthetic fixtures, and anomaly baselines (WBS N20).

import type {
  AnomalyBaseline,
  RegressionCase,
  RegressionFixtureResource,
  RegressionProjectSpec,
  RegressionRunRecord,
} from "./types";

export const REGRESSION_PROJECT_SPEC: RegressionProjectSpec = Object.freeze({
  id: "prj-regression-qa",
  key: "REGQA",
  name: "Star 回归测试专用项目 (Isolated QA)",
  tenantId: "tenant-regression-isolated",
  workspaceId: "ws-regression-qa",
  isolationMode: "strict-isolated",
  productionWriteBlocked: true,
  minCoverageThresholdPct: 95,
  description:
    "独立回归测试专用项目：严格隔离于用户与生产租户数据，仅操作合成测试夹具与隔离沙盒工作区。",
});

const INITIAL_BASELINE_TIMESTAMP = "2026-12-23T00:00:00.000Z";

export const REGRESSION_FIXTURES: readonly RegressionFixtureResource[] = Object.freeze([
  {
    id: "fix-workspace-qa",
    kind: "workspace",
    name: "隔离 QA 工作区",
    identifier: "ws-regression-qa",
    description: "严格隔离于生产工作区的 QA 沙盒上下文，严禁跨租户写回。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "fix-git-repo-qa",
    kind: "git_repo",
    name: "隔离 Mock Git 仓库",
    identifier: "regqa/isolated-sandbox-repo.git",
    description: "仅用于回归验证分支合并、Worktree 状态机与 diff 断言的合成仓库。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "fix-task-card-qa",
    kind: "task_card",
    name: "合成任务卡 REGQA-001",
    identifier: "REGQA-001",
    description: "回归套件专用合成任务卡，不污染生产看板、Sprint 或统计指标。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "fix-worktree-qa",
    kind: "worktree",
    name: "隔离沙盒 Worktree",
    identifier: "wt-reg-sandbox",
    description: "绑定于 ws-regression-qa 的合成 Worktree 夹具，支持幂等销毁重建。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "fix-uat-identity-qa",
    kind: "uat_identity",
    name: "合成 UAT Mock 身份",
    identifier: "uat-reg-actor@isolated.qa.local",
    description: "仅在回归项目内使用的合成测试身份，与真实用户会话凭据隔离。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "fix-agent-session-qa",
    kind: "agent_session",
    name: "合成 Agent 会话夹具",
    identifier: "sess-reg-qa-sandbox",
    description: "用于回归校验上下文压缩、审批门禁与工具沙盒隔离的合成会话。",
    state: "ready",
    isolated: true,
    canResetSafely: true,
    productionTarget: "none",
    lastResetAt: INITIAL_BASELINE_TIMESTAMP,
  },
]);

export const HISTORICAL_ANOMALY_BASELINES: readonly AnomalyBaseline[] = Object.freeze([
  {
    id: "ano-uat-01",
    code: "UAT-ANO-01",
    title: "多视口登录按钮文本截断与卡片横向溢出",
    severity: "high",
    domain: "auth-ui",
    symptom: "360px-414px 窄屏下 Doubao/WorkBuddy 按钮宽度失衡或发生 scrollWidth > innerWidth。",
    rootCause: "登录卡片容器与按钮组缺少等宽弹性约束及超宽溢出保护。",
    preventionSpecPath: "frontend/e2e/geometric-invariants-e2e.spec.ts",
    linkedCaseId: "case-base-e2e-geo",
    layer: "E2E",
    status: "guarded",
  },
  {
    id: "ano-uat-02",
    code: "UAT-ANO-02",
    title: "未鉴权 API 路由未按 fail-closed 返回 401",
    severity: "critical",
    domain: "api-security",
    symptom: "缺失或伪造 JWT 请求核心 API 时意外返回 mock 数据而非 401 UNAUTHORIZED。",
    rootCause: "路由处理未在入口处统一执行 extractRequestActorClaims 验签拦截。",
    preventionSpecPath: "frontend/e2e/harness-security-e2e.spec.ts",
    linkedCaseId: "case-base-it-auth",
    layer: "IT",
    status: "guarded",
  },
  {
    id: "ano-uat-03",
    code: "UAT-ANO-03",
    title: "390px 移动端 RightChatRail 挤压主内容区",
    severity: "high",
    domain: "responsive-layout",
    symptom: "移动端右侧聊天栏占位未归零导致主工作区被压缩并产生横向滚动条。",
    rootCause: "窄屏断点未将 --chat-rail-w 设为 0px 或覆盖悬浮层叠规则。",
    preventionSpecPath: "frontend/e2e/uat-business-acceptance.spec.ts",
    linkedCaseId: "case-base-e2e-uat",
    layer: "E2E",
    status: "guarded",
  },
  {
    id: "ano-uat-04",
    code: "UAT-ANO-04",
    title: "本地后端弹窗未 Portal 到 document.body 导致层级裁切",
    severity: "medium",
    domain: "modal-portal",
    symptom: "局部容器 overflow-hidden 裁切弹窗内容且 z-index 被兄弟节点遮挡。",
    rootCause: "Modal 未通过 createPortal 挂载至 document.body 并设置足够 z-index。",
    preventionSpecPath: "frontend/e2e/geometric-invariants-e2e.spec.ts",
    linkedCaseId: "case-base-st-portal",
    layer: "ST",
    status: "guarded",
  },
  {
    id: "ano-uat-05",
    code: "UAT-ANO-05",
    title: "内存态 API 存储跨 Actor 数据串联泄露",
    severity: "critical",
    domain: "tenant-isolation",
    symptom: "不同认证 Actor 查询同一内存端点时可读取或修改他人创建的记录。",
    rootCause: "全局数组未按 verified actorId 分桶隔离且缺少容量驱逐上限。",
    preventionSpecPath: "frontend/src/app/api/regression-project/__tests__/regressionApi.test.ts",
    linkedCaseId: "case-base-it-isolation",
    layer: "IT",
    status: "guarded",
  },
  {
    id: "ano-uat-06",
    code: "UAT-ANO-06",
    title: "三语字典键集合漂移或 AppMatrix 模块描述重复",
    severity: "medium",
    domain: "i18n-consistency",
    symptom: "en / zh-CN / ja 字典键不一致，或 AppMatrix 新增模块描述与其他卡片雷同。",
    rootCause: "新增模块时漏同步三语字典文件或复制粘贴既有描述。",
    preventionSpecPath: "frontend/src/lib/i18n/dictionaryConsistency.test.ts",
    linkedCaseId: "case-base-ut-i18n",
    layer: "UT",
    status: "guarded",
  },
  {
    id: "ano-uat-07",
    code: "UAT-ANO-07",
    title: "导航注册表悬空路由或缺少 AppShell 挂载",
    severity: "high",
    domain: "navigation-integrity",
    symptom: "Sidebar / AppMatrix 新增模块指向 404 页面或脱离统一导航外壳。",
    rootCause: "页面未放在 (app) 路由组下或 registry.ts 与实际路由不一致。",
    preventionSpecPath: "frontend/src/lib/nav/registry.integrity.test.ts",
    linkedCaseId: "case-base-ut-nav",
    layer: "UT",
    status: "guarded",
  },
  {
    id: "ano-feishu-20029",
    code: "FEISHU-20029",
    title: "飞书 OAuth 回调 state 校验与 Token 交换失败 (20029)",
    severity: "critical",
    domain: "oauth-feishu",
    symptom: "跨站回调缺少 state Cookie 或 redirect_uri 不匹配导致飞书返回错误码 20029。",
    rootCause: "state Cookie SameSite 属性或授权回调路径拼接未对齐安全基线。",
    preventionSpecPath: "frontend/src/app/api/providers/_shared/accountSession.ts",
    linkedCaseId: "case-base-it-feishu",
    layer: "IT",
    status: "guarded",
  },
]);

export const BASELINE_REGRESSION_CASES: readonly RegressionCase[] = Object.freeze([
  {
    id: "case-base-ut-reg",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "UT",
    domain: "regression-ledger",
    title: "回归项目隔离账本与 >=95% V8 门禁评估单元测试",
    targetPath: "frontend/src/lib/regression/__tests__/regression.test.ts",
    expectedInvariant: "4 维覆盖率均 >= 95% 时门禁 PASS，任意维度 < 95% 阻断发布",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.6,
    isBaseline: true,
    isolated: true,
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-ut-i18n",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "UT",
    domain: "i18n-consistency",
    title: "三语字典键全同构与 AppMatrix 唯一描述基线",
    targetPath: "frontend/src/lib/i18n/dictionaryConsistency.test.ts",
    expectedInvariant: "en / zh-CN / ja 扁平键集合完全一致且模块描述无重复",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 99.0,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-06",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-ut-nav",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "UT",
    domain: "navigation-integrity",
    title: "导航注册表路由可达性与 AppShell 包裹契约测试",
    targetPath: "frontend/src/lib/nav/registry.integrity.test.ts",
    expectedInvariant: "ALL_MODULES 与 MODULE_GROUPS 100% 映射真实 AppShell 页面",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.2,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-07",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-it-isolation",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "IT",
    domain: "tenant-isolation",
    title: "回归项目 API Actor 严格隔离与基线删除 409 防护集成测试",
    targetPath: "frontend/src/app/api/regression-project/__tests__/regressionApi.test.ts",
    expectedInvariant: "Alice 自定义用例与执行记录对 Bob 完全不可见，基线用例禁止删除",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 97.8,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-05",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-it-auth",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "IT",
    domain: "api-security",
    title: "核心 API JWT 验签 fail-closed 与 RBAC 鉴权集成测试",
    targetPath: "frontend/src/app/api/inbox/__tests__/coreApis.test.ts",
    expectedInvariant: "未授权/伪造/过期 JWT 100% 返回 401 UNAUTHORIZED",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.4,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-02",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-it-feishu",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "IT",
    domain: "oauth-feishu",
    title: "飞书 OAuth 回调 State 校验与 AES-256-GCM 会话隔离校验",
    targetPath: "frontend/src/app/api/providers/_shared/accountSession.ts",
    expectedInvariant: "OAuth state 恒定时间比对与跨用户 ownerUserId 严格隔离",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 97.2,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "FEISHU-20029",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-st-portal",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "ST",
    domain: "geometric-invariants",
    title: "多视口几何不变式与 Modal Portal 支配性系统测试",
    targetPath: "frontend/e2e/geometric-invariants-e2e.spec.ts",
    expectedInvariant: "360..1440px 零横向溢出且模态框直接挂载于 BODY 顶层",
    priority: "P1",
    status: "passing",
    lastCoveragePct: 97.5,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-04",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-st-harness",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "ST",
    domain: "harness-security",
    title: "全链路未认证 API 阻断与零控制台报错系统测试",
    targetPath: "frontend/e2e/harness-security-e2e.spec.ts",
    expectedInvariant: "未鉴权请求全部 401 且页面 console.error/pageerror 为空",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.0,
    isBaseline: true,
    isolated: true,
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-st-qa-ui",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "ST",
    domain: "qa-portal",
    title: "/qa 回归测试专用工作台 5 标签页交互与认证门禁组件测试",
    targetPath: "frontend/src/app/(app)/qa/__tests__/qaPage.test.tsx",
    expectedInvariant: "未登录展示 /login?next=/qa 门禁，登录后 5 KPI 与 5 标签页交互全覆盖",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.1,
    isBaseline: true,
    isolated: true,
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-e2e-geo",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "E2E",
    domain: "layout-viewport",
    title: "登录页与核心路由 7 视口按钮等宽与非截断 E2E 校验",
    targetPath: "frontend/e2e/geometric-invariants-e2e.spec.ts",
    expectedInvariant: "|width(Doubao) - width(WorkBuddy)| <= 1px 且文字无截断",
    priority: "P1",
    status: "passing",
    lastCoveragePct: 97.6,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-01",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-e2e-uat",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "E2E",
    domain: "business-uat",
    title: "核心业务端到端验收与 390px 移动端 RightChatRail 遮罩隔离",
    targetPath: "frontend/e2e/uat-business-acceptance.spec.ts",
    expectedInvariant: "移动端展开/收起聊天栏不挤压主内容区且审批闭环 409 防重放",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 97.9,
    isBaseline: true,
    isolated: true,
    linkedAnomalyId: "UAT-ANO-03",
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
  {
    id: "case-base-e2e-qa",
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: "E2E",
    domain: "qa-workflow",
    title: "/qa 回归专用项目端到端闭环与夹具重置浏览器 E2E 校验",
    targetPath: "frontend/e2e/regression-project-e2e.spec.ts",
    expectedInvariant: "认证屏障、5 标签页切换、新建用例、触发 FULL 门禁与重置夹具全通过",
    priority: "P0",
    status: "passing",
    lastCoveragePct: 98.5,
    isBaseline: true,
    isolated: true,
    createdAt: INITIAL_BASELINE_TIMESTAMP,
    updatedAt: INITIAL_BASELINE_TIMESTAMP,
  },
]);

export function createInitialFixtures(nowIso = new Date().toISOString()): RegressionFixtureResource[] {
  return REGRESSION_FIXTURES.map((fixture) => ({
    ...fixture,
    state: "ready",
    lastResetAt: nowIso,
  }));
}

export function createInitialBaselineCases(nowIso = INITIAL_BASELINE_TIMESTAMP): RegressionCase[] {
  return BASELINE_REGRESSION_CASES.map((item) => ({
    ...item,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

export function buildAnomalyBaselines(
  cases: readonly RegressionCase[],
  runs: readonly RegressionRunRecord[],
): AnomalyBaseline[] {
  const caseById = new Map(cases.map((item) => [item.id, item]));
  const latestRun = runs[0];
  const latestRunMs = latestRun?.executedAtMs ?? 0;

  return HISTORICAL_ANOMALY_BASELINES.map((baseline) => {
    const linked = caseById.get(baseline.linkedCaseId);
    const linkedUpdatedMs = linked ? Date.parse(linked.updatedAt) || 0 : 0;
    const simulatedFailedInLatestRun =
      latestRun?.simulatedFailureCaseId === baseline.linkedCaseId &&
      latestRunMs >= linkedUpdatedMs;
    const regressionDetected =
      linked?.status === "failing" || simulatedFailedInLatestRun;

    return {
      ...baseline,
      status: regressionDetected ? "regression_detected" : "guarded",
    };
  });
}

const UNSAFE_PATH_PATTERN = /(^\/|^[a-zA-Z]:[\\/]|^\\\\|\.\.|[\u0000-\u001f\u007f]|<script)/i;
const PRODUCTION_TARGET_MARKERS = [
  "prod",
  "production",
  "tenant-default",
  "ws-default",
  "prj-prod",
] as const;

/** Validates that a synthetic target path stays strictly inside repo-relative isolated boundaries. */
export function isSafeIsolatedTargetPath(targetPath: string): boolean {
  const trimmed = targetPath.trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (UNSAFE_PATH_PATTERN.test(trimmed)) return false;
  return true;
}

/** Rejects identifiers attempting to reference production tenants, workspaces, or projects. */
export function referencesProductionScope(identifier: string): boolean {
  const lower = identifier.trim().toLowerCase();
  if (!lower) return false;
  if (
    lower === REGRESSION_PROJECT_SPEC.id ||
    lower === REGRESSION_PROJECT_SPEC.workspaceId ||
    lower === REGRESSION_PROJECT_SPEC.tenantId ||
    lower === REGRESSION_PROJECT_SPEC.key.toLowerCase()
  ) {
    return false;
  }
  return PRODUCTION_TARGET_MARKERS.some(
    (marker) => lower === marker || lower.startsWith(`${marker}-`) || lower.includes(`/${marker}/`),
  );
}
