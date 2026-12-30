// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, Bot, CheckCircle2, Gauge, Lock, Pause, Play, ShieldAlert, Square, Workflow } from "lucide-react";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";
import { useStore } from "@/lib/store";
import {
  cancelStarLangGraphThread,
  resolveCurrentHumanApproverId,
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";

/**
 * Multica-grade Swarm Live Cockpit (N25.2):
 * Displays active parallel Runtime Bots, file/resource leases, task assignments,
 * and one-click Pause / Resume / Takeover controls inside `/agents`.
 */
export function SwarmLiveCockpit() {
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);
  const toggleCustomBotStatus = useLocalRuntimeAgentStore((s) => s.toggleCustomBotStatus);
  const workItems = useStore((s) => s.workItems);
  const leases = useCollaborationCoordinator((s) => s.humanLeases);
  const conflicts = useCollaborationCoordinator((s) => s.conflicts);
  const unreadConflicts = conflicts.filter((c) => c.status === "unread");

  const threadsMap = useLangGraphRuntimeStore((s) => s.threads);
  const recentThreads = Object.values(threadsMap)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);
  const interruptedCount = recentThreads.filter((t) => t.status === "interrupted").length;
  const [threadNotice, setThreadNotice] = useState<string | null>(null);

  const activeCount = customBots.filter((b) => b.status === "active").length;
  const maxConcurrentBudget = Math.max(4, customBots.length || 4);
  const runningOrInterrupted = recentThreads.filter(
    (t) => t.status === "running" || t.status === "interrupted",
  ).length;
  const totalCheckpointsUsed = recentThreads.reduce(
    (sum, t) => sum + t.checkpoints.length,
    0,
  );
  const stepBudgetCap = 64;
  const budgetPct = Math.min(100, Math.round((totalCheckpointsUsed / stepBudgetCap) * 100));

  const handleCockpitCancel = (threadId: string) => {
    setThreadNotice(null);
    const res = cancelStarLangGraphThread(
      threadId,
      resolveCurrentHumanApproverId(),
      "蜂群指挥台人工终止",
    );
    setThreadNotice(
      res.ok ? `线程 ${threadId.slice(0, 14)} 已终止并保留检查点` : res.error ?? "终止失败",
    );
  };

  const handleCockpitDecision = async (threadId: string, decision: "approve" | "reject") => {
    setThreadNotice(null);
    const res = await resumeStarLangGraphThread(threadId, {
      decision,
      approverId: resolveCurrentHumanApproverId(),
      reason: decision === "reject" ? "蜂群指挥台人工驳回" : undefined,
    });
    setThreadNotice(
      res.ok
        ? decision === "approve"
          ? `线程 ${threadId.slice(0, 14)} 已恢复并完成`
          : `线程 ${threadId.slice(0, 14)} 已驳回`
        : res.error ?? "操作失败",
    );
  };

  return (
    <section
      data-testid="swarm-live-cockpit"
      className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-accent" />
          <div>
            <h2 className="text-sm font-bold text-ink">蜂群实时指挥台（Swarm Live Cockpit）</h2>
            <p className="text-[11px] text-ink-mute">
              活跃 Bot {activeCount}/{customBots.length} · LangGraph 待审批 {interruptedCount} · 活跃资源租约{" "}
              {leases.length} · 未裁决冲突 {unreadConflicts.length}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/local-runtime"
            className="rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink-dim hover:border-accent hover:text-ink"
          >
            配置 Runtime Bot →
          </Link>
          <Link
            href="/inbox"
            className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20"
          >
            审批与冲突收件箱 →
          </Link>
        </div>
      </div>

      {/* Atomic Concurrency & Step Budget Telemetry Bar */}
      <div
        data-testid="cockpit-budget-meter"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-bg-soft/50 px-3 py-2 text-[11px]"
      >
        <div className="flex items-center gap-2 text-ink-dim">
          <Gauge size={13} className="text-accent shrink-0" />
          <span>
            并发槽位：<strong className="font-mono text-ink">{runningOrInterrupted}/{maxConcurrentBudget}</strong>
          </span>
          <span>·</span>
          <span>
            检查点步数配额：<strong className="font-mono text-ink">{totalCheckpointsUsed}/{stepBudgetCap}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 min-w-[140px]">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-card border border-line/60">
            <div
              className={`h-full transition-all ${budgetPct > 80 ? "bg-warn" : "bg-accent"}`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
          <span className="font-mono text-[10px] text-ink-mute">{budgetPct}%</span>
        </div>
      </div>

      {customBots.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-bg-soft/40 p-4 text-center text-xs text-ink-mute">
          尚未创建自定义 Runtime Bot。前往{" "}
          <Link href="/local-runtime" className="text-accent hover:underline">
            本地 Runtime
          </Link>{" "}
          桥接本地 CLI Agent 后即可在此进行多智能体并行编排与人工接管。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {customBots.map((bot) => {
            const ownedTasks = workItems.filter((w) => w.assignee_id === bot.id);
            const active = bot.status === "active";
            return (
              <div
                key={bot.id}
                data-testid={`cockpit-bot-${bot.id}`}
                className="rounded-lg border border-line bg-bg-soft/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink truncate">
                    <Bot size={13} className="text-accent shrink-0" />
                    {bot.name}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                      active ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"
                    }`}
                  >
                    {bot.status}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-ink-mute">
                  CLI: {bot.agentId} · 负责任务: {ownedTasks.length}
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => toggleCustomBotStatus(bot.id)}
                    className="cursor-pointer inline-flex items-center gap-1 rounded border border-line bg-bg-card px-2 py-1 text-[10px] text-ink hover:border-accent"
                  >
                    {active ? <Pause size={10} /> : <Play size={10} />}
                    {active ? "暂停" : "恢复"}
                  </button>
                  <Link
                    href="/canvas"
                    className="rounded border border-line bg-bg-card px-2 py-1 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
                  >
                    在画布中定位
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {recentThreads.length > 0 && (
        <div
          data-testid="cockpit-langgraph-threads"
          className="rounded-lg border border-line bg-bg-soft/40 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Workflow size={13} className="text-accent" />
              内部 LangGraph 编排线程（{recentThreads.length}）
            </span>
            {threadNotice && (
              <span className="font-mono text-[10px] text-ok">{threadNotice}</span>
            )}
          </div>
          <ul className="divide-y divide-line/50 text-xs">
            {recentThreads.map((tr) => (
              <li
                key={tr.threadId}
                data-testid={`cockpit-thread-${tr.threadId}`}
                className="flex flex-wrap items-center justify-between gap-2 py-1.5"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-ink truncate">{tr.name}</span>
                  <span className="ml-2 font-mono text-[10px] text-ink-mute">
                    {tr.status} · 节点:{tr.activeNodeId} · 检查点:{tr.checkpoints.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {tr.status === "interrupted" && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCockpitDecision(tr.threadId, "approve")}
                        className="cursor-pointer inline-flex items-center gap-1 rounded border border-ok/40 bg-ok/15 px-2 py-0.5 text-[10px] font-semibold text-ok hover:bg-ok/25"
                      >
                        <CheckCircle2 size={10} /> 批准继续
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCockpitDecision(tr.threadId, "reject")}
                        className="cursor-pointer rounded border border-err/40 bg-err/10 px-2 py-0.5 text-[10px] font-semibold text-err hover:bg-err/20"
                      >
                        驳回
                      </button>
                    </>
                  )}
                  {(tr.status === "running" || tr.status === "interrupted") && (
                    <button
                      type="button"
                      data-testid={`cockpit-cancel-${tr.threadId}`}
                      onClick={() => handleCockpitCancel(tr.threadId)}
                      className="cursor-pointer inline-flex items-center gap-1 rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-[10px] font-semibold text-warn hover:bg-warn/20"
                    >
                      <Square size={9} /> 终止
                    </button>
                  )}
                  <Link
                    href={
                      tr.workItemId
                        ? `/work-item/${encodeURIComponent(tr.workItemId)}`
                        : tr.canvasId
                          ? `/canvas/${encodeURIComponent(tr.canvasId)}`
                          : "/canvas"
                    }
                    className="rounded border border-line bg-bg-card px-2 py-0.5 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
                  >
                    查看 →
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {leases.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-mono text-ink-mute">
          <Lock size={11} className="text-accent" />
          {leases.slice(0, 6).map((l) => (
            <span
              key={l.leaseId}
              className="rounded border border-line bg-bg-soft px-1.5 py-0.5"
            >
              {l.resourceKey} ({l.actorName})
            </span>
          ))}
        </div>
      )}

      {unreadConflicts.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-1.5 text-xs text-warn">
          <ShieldAlert size={13} />
          检测到 {unreadConflicts.length} 项并发编辑冲突，已自动路由至 /inbox 等待人工裁决。
        </div>
      )}
    </section>
  );
}
