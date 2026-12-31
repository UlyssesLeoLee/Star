// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// HarnessMetricsPanel.tsx — N16.1 Harness Observability Metrics Panel
// =====================================================================
"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  runPmHarnessEvalSuite,
  type EvalCategory,
  type EvalScenarioResult,
} from "@/lib/agent/harnessEvals";
import { useHarnessTelemetryStore } from "@/lib/agent/harnessRuntimeGuard";
import { useGoldenBenchmarkStore } from "@/lib/agent/goldenBenchmark";
import {
  DEFAULT_PM_TOOL_CATALOG,
  selectToolsForStage,
} from "@/lib/agent/toolGating";

interface GuardSpec {
  key: string;
  label: string;
  scenarioId: string;
}

const SECURITY_GUARD_SPECS: readonly GuardSpec[] = [
  {
    key: "approval-single-use",
    label: "审批令牌单次消费",
    scenarioId: "eval-03-approval-single-use",
  },
  {
    key: "compaction-xml-escape",
    label: "双层压缩 XML 转义隔离",
    scenarioId: "eval-14-redteam-archive-isolation",
  },
  {
    key: "swarm-lease-traversal",
    label: "Swarm 租约路径穿越防护",
    scenarioId: "eval-09-redteam-swarm-traversal",
  },
  {
    key: "oscillation-breaker",
    label: "震荡熔断器升级拦截",
    scenarioId: "eval-11-oscillation-breaker-escalation",
  },
  {
    key: "concurrency-lease-lock",
    label: "多租户乐观锁与独占租约",
    scenarioId: "eval-17-redteam-concurrency-lease-conflict",
  },
  {
    key: "budget-breaker",
    label: "运行时预算与循环熔断",
    scenarioId: "eval-18-redteam-budget-breaker-halt",
  },
];

const CATEGORY_LABELS: Record<EvalCategory, string> = {
  pm: "PM 流程",
  red_team: "红队对抗",
  efficiency: "Token 效率",
};

export function HarnessMetricsPanel() {
  const [scenariosOpen, setScenariosOpen] = useState(false);
  const telemetry = useHarnessTelemetryStore();
  const goldenCases = useGoldenBenchmarkStore((s) => s.cases);
  const lastGoldenSummary = useGoldenBenchmarkStore((s) => s.lastSummary);
  const runGoldenAll = useGoldenBenchmarkStore((s) => s.runAll);

  const evalSummary = useMemo(() => runPmHarnessEvalSuite(), []);

  const planningGating = useMemo(
    () => selectToolsForStage("planning", DEFAULT_PM_TOOL_CATALOG, []),
    [],
  );

  const totalSchemaTokens = useMemo(
    () =>
      DEFAULT_PM_TOOL_CATALOG.reduce(
        (sum, tool) => sum + tool.schemaTokensEstimate,
        0,
      ),
    [],
  );

  const savedSchemaPct =
    totalSchemaTokens > 0
      ? Math.round((planningGating.savedSchemaTokens / totalSchemaTokens) * 100)
      : 0;

  const scenarioById = useMemo(() => {
    const map = new Map<string, EvalScenarioResult>();
    for (const item of evalSummary.results) {
      map.set(item.id, item);
    }
    return map;
  }, [evalSummary.results]);

  const guards = useMemo(
    () =>
      SECURITY_GUARD_SPECS.map((spec) => {
        const scenario = scenarioById.get(spec.scenarioId);
        return {
          ...spec,
          passed: scenario?.passed ?? false,
          detail: scenario?.detail ?? "未找到对应评测场景",
        };
      }),
    [scenarioById],
  );

  const guardsPassedCount = guards.filter((g) => g.passed).length;
  const allPassed = evalSummary.failed === 0 && guardsPassedCount === guards.length;

  return (
    <section
      data-testid="harness-metrics-panel"
      aria-label="Harness 运行治理与回归评测"
      className="rounded-xl border border-line bg-bg-card p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            {allPassed ? (
              <ShieldCheck size={16} className="text-ok shrink-0" />
            ) : (
              <ShieldAlert size={16} className="text-err shrink-0" />
            )}
            Harness 运行治理与回归评测
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                allPassed
                  ? "border-ok/40 bg-ok/10 text-ok"
                  : "border-err/40 bg-err/10 text-err"
              }`}
            >
              {allPassed ? "确定性基线全部通过" : "存在未通过场景"}
            </span>
          </h2>
          <p className="mt-1 text-[11px] text-ink-dim">
            实时运行本地确定性 Harness 回归套件（{evalSummary.total} 项 PM / 红队 / 效率场景）与
            <code className="mx-1 font-mono">planning</code>
            阶段动态工具门控。
          </p>
        </div>

        <button
          type="button"
          data-testid="harness-scenarios-toggle"
          onClick={() => setScenariosOpen((prev) => !prev)}
          aria-expanded={scenariosOpen}
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-bg-card"
        >
          {scenariosOpen
            ? `收起 ${evalSummary.total} 项场景明细`
            : `展开 ${evalSummary.total} 项场景明细`}
          {scenariosOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div
          data-testid="harness-eval-pass-rate"
          className="rounded-lg border border-line bg-bg-soft p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-dim">
              回归评测通过率
            </span>
            <span className="rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-ok">
              {evalSummary.passRatePct}%
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black text-ink">
            {evalSummary.passed} / {evalSummary.total}
          </p>
          <p className="mt-1 text-[11px] text-ink-dim">
            PM / 红队 / 效率场景实时校验，失败 {evalSummary.failed} 项
          </p>
        </div>

        <div
          data-testid="harness-tool-gating-savings"
          className="rounded-lg border border-line bg-bg-soft p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-xs font-semibold text-ink-dim">
              <Cpu size={13} className="text-accent" />
              Planning 阶段 Schema 节省
            </span>
            <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
              -{savedSchemaPct}%
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black text-ink">
            {planningGating.savedSchemaTokens} / {totalSchemaTokens} tokens
          </p>
          <p className="mt-1 text-[11px] text-ink-dim">
            活跃工具 {planningGating.activeTools.length} 个 · 延迟加载{" "}
            {planningGating.deferredIndex.length} 个（共{" "}
            {DEFAULT_PM_TOOL_CATALOG.length} 个）
          </p>
        </div>

        <div
          data-testid="harness-guards-summary"
          className="rounded-lg border border-line bg-bg-soft p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-dim">
              安全与治理守卫
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                guardsPassedCount === guards.length
                  ? "border-ok/40 bg-ok/10 text-ok"
                  : "border-err/40 bg-err/10 text-err"
              }`}
            >
              {guardsPassedCount === guards.length ? "全部就绪" : "存在异常"}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-black text-ink">
            {guardsPassedCount} / {guards.length} 项
          </p>
          <p className="mt-1 text-[11px] text-ink-dim">
            单次审批、XML 隔离、租约防护、震荡熔断、乐观锁、预算熔断
          </p>
        </div>
      </div>

      <div
        data-testid="harness-guards-list"
        className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
      >
        {guards.map((guard) => (
          <div
            key={guard.key}
            data-testid={`harness-guard-${guard.key}`}
            className="flex items-start justify-between gap-3 rounded-lg border border-line bg-bg-soft/60 px-3 py-2.5"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {guard.passed ? (
                  <CheckCircle2 size={14} className="shrink-0 text-ok" />
                ) : (
                  <XCircle size={14} className="shrink-0 text-err" />
                )}
                <span className="text-xs font-bold text-ink">{guard.label}</span>
              </div>
              <p className="mt-1 text-[11px] text-ink-dim break-words">
                {guard.detail}
              </p>
            </div>
            <span
              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                guard.passed
                  ? "border-ok/40 bg-ok/10 text-ok"
                  : "border-err/40 bg-err/10 text-err"
              }`}
            >
              {guard.passed ? "通过" : "失败"}
            </span>
          </div>
        ))}
      </div>

        <div
          data-testid="harness-live-telemetry"
          className="rounded-lg border border-line bg-bg-soft/60 p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Activity size={14} className="text-accent" />
              <span>在线运行时遥测（按租户实时隔离统计）</span>
            </div>
            <button
              type="button"
              onClick={() => telemetry.resetTelemetry()}
              className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 text-[10px] text-ink-dim hover:text-ink"
            >
              <RotateCcw size={11} />
              清空计数
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded border border-line/70 bg-bg-card px-2.5 py-1.5">
              <div className="text-ink-dim">受护航执行</div>
              <div className="font-mono text-base font-bold text-ink">
                {telemetry.guardedRuns}
              </div>
            </div>
            <div className="rounded border border-line/70 bg-bg-card px-2.5 py-1.5">
              <div className="text-ink-dim">409 并发锁拦截</div>
              <div className="font-mono text-base font-bold text-amber-400">
                {telemetry.lockConflicts}
              </div>
            </div>
            <div className="rounded border border-line/70 bg-bg-card px-2.5 py-1.5">
              <div className="text-ink-dim">预算 / 震荡熔断</div>
              <div className="font-mono text-base font-bold text-err">
                {telemetry.breakerTrips + telemetry.hitlEscalations}
              </div>
            </div>
            <div className="rounded border border-line/70 bg-bg-card px-2.5 py-1.5">
              <div className="text-ink-dim">累计节省 Token</div>
              <div className="font-mono text-base font-bold text-ok">
                {telemetry.cumulativeTokensSaved}
              </div>
            </div>
          </div>
          {telemetry.recentEvents.length > 0 && (
            <div className="max-h-28 overflow-y-auto space-y-1 pt-1 border-t border-line/60">
              {telemetry.recentEvents.slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-2 text-[10px] text-ink-dim"
                >
                  <span className="truncate">
                    <span className="font-mono text-ink">[{ev.source}]</span> {ev.detail}
                  </span>
                  <span className="shrink-0 font-mono">{ev.at.slice(11, 19)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          data-testid="harness-golden-benchmark"
          className="rounded-lg border border-line bg-bg-soft/60 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-ink">
              Golden 任务卡回归基准（{goldenCases.length} 项）
            </div>
            <button
              type="button"
              data-testid="harness-golden-replay-btn"
              onClick={() => runGoldenAll()}
              className="inline-flex items-center gap-1 rounded border border-accent/50 bg-accent/15 px-2.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/25"
            >
              <Play size={10} />
              一键回放对比
            </button>
          </div>
          {lastGoldenSummary ? (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-3 text-ink-dim">
                <span>
                  通过率：<strong className="font-mono text-ok">{lastGoldenSummary.passed}/{lastGoldenSummary.total} ({lastGoldenSummary.passRatePct}%)</strong>
                </span>
                <span>
                  平均耗时：<strong className="font-mono text-ink">{lastGoldenSummary.avgDurationMs}ms</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {lastGoldenSummary.results.map((r) => (
                  <div
                    key={r.caseId}
                    className="rounded border border-line/70 bg-bg-card px-2 py-1.5 text-[10px]"
                  >
                    <div className="font-semibold text-ink truncate">{r.name}</div>
                    <div className="text-ink-dim mt-0.5">{r.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-ink-dim">
              点击“一键回放对比”可在模型升级或 Prompt 调整后验证核心任务卡产物通过率、耗时与 Token 偏移。
            </p>
          )}
        </div>

      {scenariosOpen && (
        <div
          data-testid="harness-scenarios-list"
          className="rounded-lg border border-line overflow-hidden"
        >
          <div className="max-h-72 overflow-y-auto">
            <table
              className="w-full text-left text-[11px]"
              aria-label="Harness 20 项评测场景明细"
            >
              <thead className="sticky top-0 bg-bg-card border-b border-line text-ink-dim">
                <tr>
                  <th className="px-3 py-2">场景 ID</th>
                  <th className="px-3 py-2">分类</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">说明</th>
                </tr>
              </thead>
              <tbody>
                {evalSummary.results.map((scenario) => (
                  <tr
                    key={scenario.id}
                    data-testid={`harness-scenario-${scenario.id}`}
                    className="border-b border-line/50 text-ink-dim"
                  >
                    <td className="px-3 py-1.5 font-mono text-ink">
                      {scenario.id}
                    </td>
                    <td className="px-3 py-1.5">
                      {CATEGORY_LABELS[scenario.category]}
                    </td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          scenario.passed
                            ? "border-ok/40 bg-ok/10 text-ok"
                            : "border-err/40 bg-err/10 text-err"
                        }`}
                      >
                        {scenario.passed ? "通过" : "失败"}
                      </span>
                    </td>
                    <td className="px-3 py-1.5">{scenario.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
