// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

// =====================================================================
// /review — 质量评审与自动化验证中心 (Review + QA 整合, 零 mock 数据)
//   - Tab 1 (reviews): 实时聚合工作区真实待评审/阻塞/已验收任务卡与 PR，
//     支持直接批准 (→ done) 或退回修改 (→ in_progress)。
//   - Tab 2 (qa): 内嵌独立回归验证与隔离测试面板 (QaPortalClient)。
// =====================================================================

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import {
  CheckCircle2,
  FlaskConical,
  GitPullRequest,
  MessageSquareWarning,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { StatusPill } from "@/components/StatusPill";
import { QaPortalClient } from "@/app/(app)/qa/components/QaPortalClient";
import type { WorkItemStatus } from "@/types/ids";

type ReviewPortalTab = "reviews" | "qa";
type QueueFilter = "all" | "review" | "blocked" | "done";

export default function ReviewPage() {
  const workItems = useStore((s) => s.workItems);
  const pullRequests = useStore((s) => s.pullRequests);
  const transitionWorkItem = useStore((s) => s.transitionWorkItem);

  const [activeTab, setActiveTab] = useState<ReviewPortalTab>("reviews");
  const [statusFilter, setStatusFilter] = useState<QueueFilter>("all");
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "qa") setActiveTab("qa");
  }, []);

  const reviewItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workItems
      .filter((w) => w.status === "review" || w.status === "blocked" || w.status === "done")
      .filter((w) => (statusFilter === "all" ? true : w.status === statusFilter))
      .filter((w) => {
        if (!q) return true;
        return (
          w.key.toLowerCase().includes(q) ||
          w.title.toLowerCase().includes(q) ||
          (w.description ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (s: WorkItemStatus) => (s === "review" ? 0 : s === "blocked" ? 1 : 2);
        return rank(a.status) - rank(b.status) || b.updated_at.localeCompare(a.updated_at);
      });
  }, [query, statusFilter, workItems]);

  const pendingPrs = useMemo(
    () => pullRequests.filter((pr) => pr.status === "review_required" || pr.status === "ci_failed"),
    [pullRequests],
  );

  const handleDecision = (id: string, key: string, nextStatus: WorkItemStatus, label: string) => {
    transitionWorkItem(id, nextStatus);
    setFeedback(`${key} 已${label}`);
    window.setTimeout(() => setFeedback(null), 2000);
  };

  const counts = useMemo(
    () => ({
      review: workItems.filter((w) => w.status === "review").length,
      blocked: workItems.filter((w) => w.status === "blocked").length,
      done: workItems.filter((w) => w.status === "done").length,
    }),
    [workItems],
  );

  return (
    <div className="flex h-full flex-col bg-bg" data-testid="review-page">
      {/* Header + Unified Review/QA Tabs */}
      <header className="border-b border-line bg-bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-accent" />
          <div>
            <h1 className="text-sm font-bold text-ink">质量评审与自动化验证</h1>
            <p className="text-[11px] text-ink-mute">
              统一承接任务卡验收评审、异常 PR 与隔离回归测试门禁
            </p>
          </div>
          {feedback && (
            <span className="ml-2 rounded border border-ok/30 bg-ok/10 px-2 py-0.5 text-[11px] text-ok">
              {feedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-soft p-1">
          <button
            type="button"
            data-testid="review-tab-reviews"
            onClick={() => setActiveTab("reviews")}
            className={clsx(
              "cursor-pointer inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
              activeTab === "reviews"
                ? "bg-accent/15 text-accent font-semibold"
                : "text-ink-dim hover:text-ink",
            )}
          >
            <ShieldCheck size={12} />
            代码与交付评审 ({counts.review + counts.blocked})
          </button>
          <button
            type="button"
            data-testid="review-tab-qa"
            onClick={() => setActiveTab("qa")}
            className={clsx(
              "cursor-pointer inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
              activeTab === "qa"
                ? "bg-accent/15 text-accent font-semibold"
                : "text-ink-dim hover:text-ink",
            )}
          >
            <FlaskConical size={12} />
            自动化验证 / QA
          </button>
        </div>
      </header>

      {activeTab === "qa" ? (
        <div className="flex-1 min-h-0 overflow-y-auto" data-testid="review-qa-embedded">
          <QaPortalClient />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 max-w-5xl w-full mx-auto space-y-4">
          {/* Filter + Search bar */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", `全部 (${counts.review + counts.blocked + counts.done})`],
                ["review", `待评审 (${counts.review})`],
                ["blocked", `阻塞 (${counts.blocked})`],
                ["done", `已验收 (${counts.done})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={clsx(
                  "cursor-pointer rounded-lg border px-2.5 py-1 text-xs transition-colors",
                  statusFilter === k
                    ? "border-accent bg-accent/15 text-accent font-semibold"
                    : "border-line bg-bg-card text-ink-dim hover:text-ink",
                )}
              >
                {lbl}
              </button>
            ))}

            <div className="relative ml-auto">
              <Search size={12} className="absolute left-2.5 top-2 text-ink-mute" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索任务编号或标题…"
                className="h-7 w-56 rounded-lg border border-line bg-bg-soft pl-7 pr-2 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Actionable PRs if any */}
          {pendingPrs.length > 0 && (
            <section className="rounded-xl border border-warn/40 bg-warn/5 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-warn">
                <span className="inline-flex items-center gap-1.5">
                  <GitPullRequest size={13} /> 待处理 Pull Request（{pendingPrs.length}）
                </span>
                <Link href="/git" className="text-accent hover:underline font-medium">
                  前往 Git 管理 →
                </Link>
              </div>
              <div className="space-y-1.5">
                {pendingPrs.map((pr) => (
                  <div
                    key={pr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-bg-card px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-accent mr-1.5">#{pr.number}</span>
                      <span className="font-medium text-ink">{pr.title}</span>
                      <span className="ml-2 font-mono text-[11px] text-ink-mute">
                        {pr.source_branch} → {pr.target_branch}
                      </span>
                    </div>
                    <StatusPill value={pr.status} size="xs" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Live WorkItem Review Queue */}
          {reviewItems.length === 0 ? (
            <div
              data-testid="review-empty"
              className="rounded-xl border border-dashed border-line bg-bg-card/60 p-10 text-center space-y-2"
            >
              <ShieldCheck size={28} className="mx-auto text-ink-mute opacity-70" />
              <p className="text-sm font-semibold text-ink">当前没有待评审或已阻塞的任务卡</p>
              <p className="text-xs text-ink-mute">
                当看板中的任务进入「review / blocked / done」状态后，会实时同步到此队列供独立评审。
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                <Link
                  href="/kanban"
                  className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                >
                  前往看板 →
                </Link>
                <button
                  type="button"
                  onClick={() => setActiveTab("qa")}
                  className="cursor-pointer rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs text-ink-dim hover:text-ink"
                >
                  切换到自动化验证 / QA
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2" data-testid="review-list">
              {reviewItems.map((wi) => (
                <div
                  key={wi.id}
                  data-testid={`review-item-${wi.id}`}
                  className="rounded-xl border border-line bg-bg-card p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-accent">{wi.key}</span>
                      <StatusPill value={wi.status} size="xs" />
                      <span className="rounded bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-mute">
                        {wi.priority}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-ink truncate">{wi.title}</div>
                    {wi.description && (
                      <p className="text-xs text-ink-dim line-clamp-2">{wi.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {wi.status !== "done" && (
                      <button
                        type="button"
                        onClick={() => handleDecision(wi.id, wi.key, "done", "批准通过")}
                        className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-ok/40 bg-ok/15 px-2.5 py-1 text-xs font-semibold text-ok hover:bg-ok/25"
                      >
                        <CheckCircle2 size={12} /> 批准通过
                      </button>
                    )}
                    {(wi.status === "review" || wi.status === "blocked") && (
                      <button
                        type="button"
                        onClick={() => handleDecision(wi.id, wi.key, "in_progress", "退回进行中")}
                        className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1 text-xs font-medium text-warn hover:bg-warn/20"
                      >
                        <MessageSquareWarning size={12} /> 退回修改
                      </button>
                    )}
                    <Link
                      href={`/work-item/${encodeURIComponent(wi.id)}`}
                      className="rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink-dim hover:border-accent hover:text-ink"
                    >
                      打开卡片
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
