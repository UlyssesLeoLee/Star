/*
@cypher schema=1 source_sha256=a9ca09473686d2a781ce959fdce8053e31a87dc3ebb9c30f64bce5f759545cdf
MERGE (self:File {path:"frontend/src/app/workflow/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/workflow/page.tsx::WorkflowPage",kind:"component"})
MERGE (scheduleSection:Symbol {id:"frontend/src/app/workflow/page.tsx::AuthorizedScheduleRulesSection",kind:"component"})
MERGE (runHook:Symbol {id:"frontend/src/lib/run/runDirectorySession.tsx::useRunDirectory",kind:"function"})
MERGE (groupHook:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::useWorktreeGroupApi",kind:"function"})
MERGE (listSchedule:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.listScheduleRules",kind:"method"})
MERGE (self)-[:DEFINES]->(page)
MERGE (self)-[:DEFINES]->(scheduleSection)
MERGE (page)-[:CALLS]->(scheduleSection)
MERGE (scheduleSection)-[:CALLS]->(runHook)
MERGE (scheduleSection)-[:CALLS]->(groupHook)
MERGE (scheduleSection)-[:CALLS]->(listSchedule)
@endcypher
*/
"use client";

// =====================================================================
// /workflow — 低代码流程独立页 (per 2026-11-14 用户发令:
//   无限画布类全部归纳进 canvas; 不能整合的 (低代码流程/状态机) 改单独页面)
//   workflows 状态机: 状态流 + transitions 表 (触发/守卫)
// =====================================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { StatusPill } from "@/components/StatusPill";
import { ArrowRight, Clock, Lock, RefreshCw, ShieldAlert, Workflow } from "lucide-react";
import { useRunDirectory } from "@/lib/run/runDirectorySession";
import { useWorktreeGroupApi, useWorktreeGroupSessionState } from "@/lib/group/groupProjection";
import { GroupApiError, type ScheduleRuleRecord } from "@/lib/group/worktreeGroupApi";

const SCHEDULE_RULE_PAGE_SIZE = 20;
const MAX_LOADED_SCHEDULE_RULES = 200;

function formatScheduleError(error: unknown): string {
  if (error instanceof GroupApiError) {
    if (error.status === 401) return "宿主会话认证已失效，请重新连接后重试。";
    if (error.status === 403) return "当前账号无权读取该 Engineering Run 的定时规则 (403)。";
    return `${error.message} (${error.code})`;
  }
  return error instanceof Error ? error.message : "读取定时规则失败。";
}

function AuthorizedScheduleRulesSection() {
  const runDirectory = useRunDirectory();
  const groupClient = useWorktreeGroupApi();
  const groupSession = useWorktreeGroupSessionState();

  const hasHostProvider = runDirectory.status !== "missing" || groupSession.status !== "unavailable";
  const focusedProjectId =
    runDirectory.focus?.run_context.project_id ??
    runDirectory.focus?.focus?.project_id ??
    null;
  const focusedRunId =
    runDirectory.focus?.run_context.engineering_run_id ??
    runDirectory.focus?.focus?.engineering_run_id ??
    null;
  const activeClient =
    runDirectory.status === "ready" && groupSession.status === "ready" ? groupClient : null;

  const [rules, setRules] = useState<ScheduleRuleRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const epochRef = useRef(0);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    epochRef.current += 1;
    const epoch = epochRef.current;
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setRules([]);
    setNextCursor(null);
    setError(null);
    setTruncated(false);
    setLoadingMore(false);

    if (!activeClient || !focusedProjectId || !focusedRunId) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    activeClient
      .listScheduleRules(focusedProjectId, focusedRunId, { limit: SCHEDULE_RULE_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || epochRef.current !== epoch) return;
        const bounded = page.rules.slice(0, MAX_LOADED_SCHEDULE_RULES);
        setRules(bounded);
        setNextCursor(page.next_after_rule_id);
        setTruncated(Boolean(page.next_after_rule_id) && bounded.length >= MAX_LOADED_SCHEDULE_RULES);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || epochRef.current !== epoch) return;
        setRules([]);
        setNextCursor(null);
        setError(formatScheduleError(err));
        setLoading(false);
      });

    return () => {
      controller.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, [activeClient, focusedProjectId, focusedRunId, reloadTick]);

  const handleLoadMore = useCallback(() => {
    if (!activeClient || !focusedProjectId || !focusedRunId || !nextCursor || loading || loadingMore) {
      return;
    }
    if (rules.length >= MAX_LOADED_SCHEDULE_RULES) {
      setTruncated(true);
      return;
    }
    const epoch = epochRef.current;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    setError(null);

    activeClient
      .listScheduleRules(
        focusedProjectId,
        focusedRunId,
        { limit: SCHEDULE_RULE_PAGE_SIZE, after_rule_id: nextCursor },
        controller.signal,
      )
      .then((page) => {
        if (controller.signal.aborted || epochRef.current !== epoch) return;
        setRules((prev) => {
          const seen = new Set(prev.map((item) => item.rule_id));
          const merged = [...prev];
          for (const item of page.rules) {
            if (seen.has(item.rule_id)) continue;
            seen.add(item.rule_id);
            merged.push(item);
            if (merged.length >= MAX_LOADED_SCHEDULE_RULES) break;
          }
          setTruncated(Boolean(page.next_after_rule_id) && merged.length >= MAX_LOADED_SCHEDULE_RULES);
          return merged;
        });
        setNextCursor(page.next_after_rule_id);
        setLoadingMore(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || epochRef.current !== epoch) return;
        setError(formatScheduleError(err));
        setLoadingMore(false);
      });
  }, [activeClient, focusedProjectId, focusedRunId, loading, loadingMore, nextCursor, rules.length]);

  const invalidated =
    hasHostProvider && (runDirectory.status === "blocked" || groupSession.status === "invalidated");

  return (
    <section
      className="mt-6 rounded-xl border border-line bg-bg-card p-4"
      data-testid="workflow-schedule-section"
      aria-label="已授权定时规则（只读）"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Clock size={14} className="text-accent" />
          <h2 className="text-xs font-semibold text-ink">已授权定时规则（只读）</h2>
          {focusedRunId && (
            <span className="font-mono text-[10px] text-ink-mute" data-testid="workflow-schedule-run-scope">
              Run {focusedRunId}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-[10px] text-warn"
            data-testid="workflow-schedule-readonly-badge"
          >
            <Lock size={10} /> 只读查看 · 定时调度执行已禁用
          </span>
          {activeClient && focusedProjectId && focusedRunId && (
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              disabled={loading || loadingMore}
              data-testid="workflow-schedule-refresh"
              className="inline-flex items-center gap-1 rounded border border-line px-2 py-0.5 text-[10px] text-ink-dim hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={10} /> 刷新
            </button>
          )}
        </div>
      </div>

      {!hasHostProvider ? (
        <p className="text-xs text-ink-mute py-3" data-testid="workflow-schedule-disconnected">
          未连接宿主认证会话 — 当前仅展示本地工作流定义，未加载服务端定时规则。
        </p>
      ) : invalidated ? (
        <div className="flex items-center gap-2 text-xs text-err py-3" role="alert" data-testid="workflow-schedule-invalidated">
          <ShieldAlert size={14} />
          <span>{runDirectory.message || groupSession.message || "宿主会话授权已失效，已清除定时规则列表。"}</span>
        </div>
      ) : !focusedProjectId || !focusedRunId ? (
        <p className="text-xs text-ink-mute py-3" data-testid="workflow-schedule-no-focus">
          请先在左侧 Project → Lane → Worktree 目录树中选中一个 Worktree，以查看对应 Engineering Run 的定时规则。
        </p>
      ) : loading ? (
        <p className="text-xs text-ink-mute py-3" data-testid="workflow-schedule-loading">
          正在加载已授权定时规则…
        </p>
      ) : error ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-xs text-err" role="alert" data-testid="workflow-schedule-error">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            data-testid="workflow-schedule-retry"
            className="shrink-0 rounded border border-err/40 px-2 py-0.5 text-[10px] font-semibold hover:bg-err/10"
          >
            重试
          </button>
        </div>
      ) : rules.length === 0 ? (
        <p className="text-xs text-ink-mute py-3" data-testid="workflow-schedule-empty">
          当前 Engineering Run 暂无已配置的定时规则。
        </p>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]" data-testid="workflow-schedule-table">
              <thead>
                <tr className="border-b border-line text-ink-mute text-left">
                  <th className="py-1.5 pr-3">规则名称</th>
                  <th className="py-1.5 pr-3">Cron</th>
                  <th className="py-1.5 pr-3">时区</th>
                  <th className="py-1.5 pr-3">版本</th>
                  <th className="py-1.5 pr-3">执行身份</th>
                  <th className="py-1.5">配置状态</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr
                    key={rule.rule_id}
                    className="border-b border-line/50 last:border-none"
                    data-testid={`workflow-schedule-row-${rule.rule_id}`}
                  >
                    <td className="py-1.5 pr-3 font-medium text-ink">{rule.display_name}</td>
                    <td className="py-1.5 pr-3 font-mono text-ink-dim">{rule.cron_expression}</td>
                    <td className="py-1.5 pr-3 font-mono text-ink-mute">{rule.time_zone}</td>
                    <td className="py-1.5 pr-3 font-mono text-ink-mute">v{rule.rule_version}</td>
                    <td className="py-1.5 pr-3 font-mono text-[10px] text-ink-mute">{rule.run_as_actor_id}</td>
                    <td className="py-1.5">
                      <span className={rule.enabled ? "text-ok font-semibold" : "text-ink-mute"}>
                        {rule.enabled ? "已配置启用（当前仅只读）" : "已停用"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {nextCursor && !truncated && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                data-testid="workflow-schedule-load-more"
                className="rounded border border-line px-3 py-1 text-[11px] font-medium text-ink-dim hover:text-accent disabled:opacity-50"
              >
                {loadingMore ? "加载中…" : "加载更多"}
              </button>
            </div>
          )}
          {truncated && (
            <p className="text-[10px] text-ink-mute" data-testid="workflow-schedule-truncated">
              已达到前端单视图上限（{MAX_LOADED_SCHEDULE_RULES} 条），请通过服务端筛选进一步查看。
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default function WorkflowPage() {
  const workflows = useStore((s) => s.workflows);
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6" data-testid="workflow-page">
      <div className="max-w-5xl mx-auto">
        <header className="mb-5">
          <h1 className="text-lg font-bold text-ink flex items-center gap-2">
            <Workflow size={18} className="text-accent" /> 低代码流程
          </h1>
          <p className="mt-1 text-xs text-ink-dim">
            每个 project 可绑定一个 workflow。state.category 决定 work-item status 字段;
            transition.trigger + guard 控制迁移。Agent 与 Workflow 均为节点，可视化编排。
          </p>
        </header>

        {workflows.length === 0 ? (
          <p className="text-xs text-ink-mute p-4 text-center">暂无工作流定义</p>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {workflows.map((wf) => (
              <div key={wf.id} className="rounded-xl border border-line bg-bg-card p-4" data-testid={`lowcode-wf-${wf.id}`}>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="text-sm font-semibold text-ink">{wf.name}</div>
                    <div className="text-xs text-ink-mute font-mono">{wf.id} · project {wf.project_id}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {wf.is_default && <span className="pill border-accent/40 text-accent bg-accent/10 text-[10px]">default</span>}
                    <span className="text-xs text-ink-dim font-mono">{wf.states.length} states · {wf.transitions.length} transitions</span>
                  </div>
                </div>

                {/* State flow */}
                <div className="flex items-center gap-1 overflow-x-auto pb-2">
                  {wf.states.map((s, i) => (
                    <div key={s.id} className="flex items-center gap-1 shrink-0">
                      <div className={`px-3 py-2 rounded-md border text-xs font-mono ${
                        s.kind === "initial" ? "border-accent/40 bg-accent/10 text-accent" :
                        s.kind === "final"   ? "border-ok/40 bg-ok/10 text-ok" :
                        "border-line bg-bg-soft text-ink"
                      }`}>
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-[9px] text-ink-mute">{s.category}</div>
                      </div>
                      {i < wf.states.length - 1 && <ArrowRight size={12} className="text-ink-mute" />}
                    </div>
                  ))}
                </div>

                {/* Transitions */}
                <div className="mt-3 pt-3 border-t border-line">
                  <div className="text-[10px] uppercase tracking-wider text-ink-mute mb-2">Transitions</div>
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-ink-mute"><th className="pb-1.5">From</th><th className="pb-1.5">To</th><th className="pb-1.5">Trigger</th><th className="pb-1.5">Guard</th></tr></thead>
                    <tbody>
                      {wf.transitions.map((t, i) => {
                        const from = wf.states.find((s) => s.id === t.from_state_id);
                        const to = wf.states.find((s) => s.id === t.to_state_id);
                        return (
                          <tr key={i} className="border-t border-line/60">
                            <td className="py-1.5"><StatusPill value={from?.category ?? "?"} size="xs" /></td>
                            <td className="py-1.5"><StatusPill value={to?.category ?? "?"} size="xs" /></td>
                            <td className="py-1.5 font-mono">{t.trigger}</td>
                            <td className="py-1.5 font-mono text-ink-dim">{t.guard ?? "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
        <AuthorizedScheduleRulesSection />
      </div>
    </div>
  );
}
