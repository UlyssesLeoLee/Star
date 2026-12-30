// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderGit2,
  GitCompare,
  GitPullRequest,
  Play,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import type { WorkItem, WorkItemStatus } from "@/types/ids";
import { useStore } from "@/lib/store";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import {
  fetchLocalGitDiff,
  fetchLocalGitStatus,
  type LocalGitDiffResult,
  type LocalGitStatusResult,
} from "@/lib/runtime/githubBridge";
import {
  dispatchIssueToPrAutonomous,
  type IssueToPrDispatchResult,
} from "@/lib/agent/issueToPrPipeline";
import {
  bindWorkItemToBranch,
  deriveDefaultTaskBranch,
} from "@/lib/agent/versionProjectBridge";
import {
  SUPPORTED_VECTOR_DIMENSIONS,
  retrieveRagContextForWorkItem,
  useVectorRagStore,
  type VectorDimension,
} from "@/lib/search/vectorRagEngine";
import {
  resolveCurrentHumanApproverId,
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import { StatusPill } from "@/components/StatusPill";

export interface WorkItemDeliveryEvidencePanelProps {
  item: WorkItem;
}

/**
 * Embedded Delivery, Git/PR Evidence, Risk-Based DoD & Autonomous Issue-to-PR
 * Dispatch panel inside `/work-item/[id]` (N24.3, N24.4, N25.1).
 */
export function WorkItemDeliveryEvidencePanel({ item }: WorkItemDeliveryEvidencePanelProps) {
  const pullRequests = useStore((s) => s.pullRequests);
  const auditEvents = useStore((s) => s.auditEvents);
  const allWorkItems = useStore((s) => s.workItems);
  const transitionWorkItem = useStore((s) => s.transitionWorkItem);
  const deliveryRecord = useDeliveryStore((s) =>
    s.records.find((r) => r.workItemId === item.id || r.workItemKey === (item.key ?? item.id)),
  );
  const vectorDimension = useVectorRagStore((s) => s.dimension);
  const setVectorDimension = useVectorRagStore((s) => s.setDimension);
  const ragAssets = useVectorRagStore((s) => s.assets);
  const addCodeAsset = useVectorRagStore((s) => s.addCodeAsset);
  const recordCodeReuse = useVectorRagStore((s) => s.recordCodeReuse);
  const [addingRagAsset, setAddingRagAsset] = useState(false);
  const [ragTitle, setRagTitle] = useState("");
  const [ragLang, setRagLang] = useState("typescript");
  const [ragFilePath, setRagFilePath] = useState("");
  const [ragSnippet, setRagSnippet] = useState("");
  const [reusedNotice, setReusedNotice] = useState<string | null>(null);

  const ragContext = useMemo(
    () =>
      retrieveRagContextForWorkItem(item, allWorkItems, {
        topK: 4,
        minSimilarity: 0.12,
        dimension: vectorDimension,
      }),
    [item, allWorkItems, vectorDimension, ragAssets],
  );
  const repos = useGitModuleStore((s) => s.repos);
  const customBots = useLocalRuntimeAgentStore((s) => s.customBots);
  const runtimeEndpointUrl = useLocalRuntimeAgentStore((s) => s.config.endpointUrl);
  const activeBots = useMemo(() => customBots.filter((b) => b.status === "active"), [customBots]);

  const [selectedBotId, setSelectedBotId] = useState<string>(() => activeBots[0]?.id ?? "");
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<IssueToPrDispatchResult | null>(null);
  const [resumeNotice, setResumeNotice] = useState<string | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitStatus, setGitStatus] = useState<LocalGitStatusResult | null>(null);
  const [gitDiff, setGitDiff] = useState<LocalGitDiffResult | null>(null);

  const itemAuditTimeline = useMemo(
    () =>
      auditEvents
        .filter(
          (ev) =>
            ev.target_id === item.id ||
            ev.payload?.work_item_id === item.id ||
            ev.payload?.workItemId === item.id,
        )
        .slice(0, 12),
    [auditEvents, item.id],
  );

  const handleLoadLocalGitEvidence = async () => {
    if (gitLoading) return;
    setGitLoading(true);
    try {
      const endpointUrl = runtimeEndpointUrl || "http://127.0.0.1:8081";
      const [statusRes, diffRes] = await Promise.all([
        fetchLocalGitStatus({ endpointUrl }),
        fetchLocalGitDiff({ endpointUrl }),
      ]);
      setGitStatus(statusRes);
      setGitDiff(diffRes);
    } finally {
      setGitLoading(false);
    }
  };

  const threads = useLangGraphRuntimeStore((s) => s.threads);
  const latestThread = useMemo(
    () =>
      Object.values(threads)
        .filter((t) => t.workItemId === item.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null,
    [item.id, threads],
  );

  const handleThreadDecision = async (decision: "approve" | "reject") => {
    if (!latestThread) return;
    setResumeNotice(null);
    const res = await resumeStarLangGraphThread(latestThread.threadId, {
      decision,
      approverId: resolveCurrentHumanApproverId(),
      reason: decision === "reject" ? "任务卡人工驳回" : undefined,
    });
    setResumeNotice(
      res.ok
        ? decision === "approve"
          ? `LangGraph 已恢复并完成交付（状态：${res.thread?.status ?? "completed"}）`
          : "已驳回并阻塞该任务"
        : res.error ?? "恢复失败",
    );
  };

  const boundRepo = useMemo(
    () => repos.find((r) => r.projectId === item.project_id) ?? repos[0],
    [item.project_id, repos],
  );
  const relatedPrs = useMemo(
    () =>
      pullRequests.filter(
        (pr) =>
          (item.branch_name && pr.source_branch === item.branch_name) ||
          pr.title.includes(item.key),
      ),
    [item.branch_name, item.key, pullRequests],
  );

  // Risk-based Definition of Done checks (N24.4)
  const dodChecks = [
    { id: "scope", label: "关联隔离分支 / Worktree 已绑定", ok: Boolean(item.branch_name || item.worktree_id) },
    { id: "owner", label: "明确责任人或执行 Agent 已指派", ok: Boolean(item.assignee_id) },
    { id: "review", label: "独立人工评审（禁止 Agent 自批）", ok: item.status === "done" },
  ];

  const handleDispatch = async () => {
    if (dispatching) return;
    setDispatching(true);
    try {
      const res = await dispatchIssueToPrAutonomous({
        workItem: item,
        botId: selectedBotId || activeBots[0]?.id || "default",
      });
      setDispatchResult(res);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="work-item-delivery-evidence">
      {(deliveryRecord || item.status === "done" || item.status === "review") && (
        <section className="bg-bg-card rounded-xl border border-emerald-500/35 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs">
            <div className="font-semibold text-emerald-300">
              交付产物与安装包 · {deliveryRecord?.packageArtifact?.fileName ?? "A2A-Office-Desktop-v1.0.0.msi"}
            </div>
            <div className="text-[11px] text-ink-mute mt-0.5">
              {deliveryRecord
                ? `编译：${deliveryRecord.compileStatus} · 部署：${deliveryRecord.deployEnvironment} (${deliveryRecord.deployStatus})`
                : "任务已进入验收/完成阶段，可在交付中心同步并下载成品包"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/delivery"
              className="rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-[11px] text-ink hover:border-accent"
            >
              前往交付中心
            </Link>
            <a
              href={
                deliveryRecord?.packageArtifact?.downloadUrl ??
                "/downloads/A2A-Office-Desktop-v1.0.0.msi"
              }
              download={
                deliveryRecord?.packageArtifact?.fileName ??
                "A2A-Office-Desktop-v1.0.0.msi"
              }
              className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
            >
              下载 MSI 安装包
            </a>
          </div>
        </section>
      )}

      {/* 1. Autonomous Issue-to-PR Dispatch (Multica N25.1) */}
      <section className="bg-bg-card rounded-xl border border-accent/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot size={15} className="text-accent" />
            <h2 className="text-xs font-bold text-ink">Agent 自治交付流水线（Issue → Branch → Review）</h2>
          </div>
          <span className="rounded border border-ok/30 bg-ok/10 px-2 py-0.5 text-[10px] font-medium text-ok">
            禁止自批 · 强制人工验收
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="选择执行 Bot"
            value={selectedBotId}
            onChange={(e) => setSelectedBotId(e.target.value)}
            className="h-8 rounded-lg border border-line bg-bg-soft px-2.5 text-xs text-ink"
          >
            {activeBots.length === 0 ? (
              <option value="">默认本地 Runtime Agent</option>
            ) : (
              activeBots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.agentId})
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={dispatching}
            data-testid="work-item-dispatch-agent"
            onClick={() => void handleDispatch()}
            className="cursor-pointer inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
          >
            <Play size={12} />
            {dispatching ? "自治执行中…" : "派发给 Agent 自治执行"}
          </button>

          <div className="ml-auto flex items-center gap-1.5">
            {(["in_progress", "review", "done"] as WorkItemStatus[]).map((st) => {
              const blockedByGate = st === "done" && latestThread?.status === "interrupted";
              return (
                <button
                  key={st}
                  type="button"
                  disabled={item.status === st || blockedByGate}
                  title={
                    blockedByGate
                      ? "请先通过下方 LangGraph 独立人工审批门禁后再完成任务"
                      : undefined
                  }
                  onClick={() => transitionWorkItem(item.id, st)}
                  className="cursor-pointer rounded-md border border-line bg-bg-soft px-2 py-1 text-[10px] text-ink-dim hover:border-accent hover:text-ink disabled:opacity-40"
                >
                  → {st}
                </button>
              );
            })}
          </div>
        </div>

        {latestThread && (
          <div
            data-testid="work-item-langgraph-bar"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <span className="font-mono font-semibold text-accent">
                LangGraph [{latestThread.status}]
              </span>
              <span className="ml-2 text-ink-dim">
                节点: {latestThread.activeNodeId} · 检查点: {latestThread.checkpoints.length} · 档案:{" "}
                {latestThread.governanceProfile}
              </span>
              {resumeNotice && (
                <div className="mt-0.5 text-[11px] text-ok">{resumeNotice}</div>
              )}
            </div>
            {latestThread.status === "interrupted" && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="work-item-langgraph-approve"
                  onClick={() => void handleThreadDecision("approve")}
                  className="cursor-pointer rounded-md border border-ok/40 bg-ok/15 px-2.5 py-1 text-[11px] font-semibold text-ok hover:bg-ok/25"
                >
                  批准并继续
                </button>
                <button
                  type="button"
                  data-testid="work-item-langgraph-reject"
                  onClick={() => void handleThreadDecision("reject")}
                  className="cursor-pointer rounded-md border border-err/40 bg-err/10 px-2.5 py-1 text-[11px] font-semibold text-err hover:bg-err/20"
                >
                  驳回
                </button>
              </div>
            )}
          </div>
        )}

        {dispatchResult && (
          <div className="space-y-1.5 rounded-lg border border-line bg-bg-soft/70 p-2.5 text-xs">
            {dispatchResult.stages.map((s) => (
              <div key={s.id} className="flex items-start gap-2">
                {s.status === "passed" ? (
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-ok" />
                ) : s.status === "awaiting_human" ? (
                  <ShieldCheck size={13} className="mt-0.5 shrink-0 text-accent" />
                ) : (
                  <AlertTriangle size={13} className="mt-0.5 shrink-0 text-err" />
                )}
                <div>
                  <span className="font-semibold text-ink">{s.label}</span>
                  <span className="ml-1.5 text-ink-dim">{s.detail}</span>
                </div>
              </div>
            ))}
            {dispatchResult.replyPreview && (
              <pre className="mt-1 whitespace-pre-wrap rounded bg-bg-card p-2 font-mono text-[10px] text-ink-dim">
                {dispatchResult.replyPreview}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* 2. Delivery Evidence, GitHub & Risk-Based DoD (Jira N24.3 / N24.4) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-bg-card rounded-xl border border-line p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-ink-mute inline-flex items-center gap-1">
              <FolderGit2 size={12} className="text-accent" /> 关联代码与 PR 证据
            </span>
            <Link href="/git" className="text-[11px] text-accent hover:underline">
              Git 管理 →
            </Link>
          </div>

          {boundRepo ? (
            <div className="text-xs">
              <a
                href={boundRepo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono font-semibold text-accent hover:underline inline-flex items-center gap-1"
              >
                {boundRepo.fullName}
                <ExternalLink size={10} />
              </a>
              {item.branch_name && (
                <div className="mt-1 font-mono text-[11px] text-ink-dim">
                  分支：{item.branch_name}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-mute">尚未绑定 GitHub 仓库（可在 /git 关联）。</p>
          )}

          {!item.branch_name && (
            <div className="flex items-center justify-between gap-2 rounded border border-dashed border-line bg-bg-soft/40 px-2.5 py-1.5">
              <span className="text-[11px] text-ink-mute">
                尚未绑定隔离分支，建议绑定后联动画布与 PR 追溯
              </span>
              <button
                type="button"
                data-testid="workitem-bind-branch-btn"
                onClick={() => bindWorkItemToBranch({ workItemId: item.id })}
                className="shrink-0 rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/20 cursor-pointer"
              >
                绑定分支 {deriveDefaultTaskBranch(item)}
              </button>
            </div>
          )}

          {relatedPrs.length > 0 ? (
            <div className="space-y-1">
              {relatedPrs.map((pr) => (
                <div
                  key={pr.id}
                  className="flex items-center justify-between rounded border border-line bg-bg-soft px-2 py-1 text-[11px]"
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    <GitPullRequest size={11} className="text-accent shrink-0" />
                    #{pr.number} {pr.title}
                  </span>
                  <StatusPill value={pr.status} size="xs" />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-ink-mute">暂无关联 PR 记录。</p>
          )}
        </div>

        <div className="bg-bg-card rounded-xl border border-line p-4 space-y-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute inline-flex items-center gap-1">
            <ShieldCheck size={12} className="text-ok" /> 验收门禁清单（DoD）
          </div>
          <ul className="space-y-1.5 text-xs">
            {dodChecks.map((chk) => (
              <li key={chk.id} className="flex items-center gap-2">
                <span
                  className={`size-2 rounded-full shrink-0 ${chk.ok ? "bg-ok" : "bg-warn"}`}
                />
                <span className={chk.ok ? "text-ink" : "text-ink-dim"}>{chk.label}</span>
              </li>
            ))}
          </ul>
          <div className="pt-1 text-[10px] font-mono text-ink-mute">
            更新时间：{item.updated_at.slice(0, 19).replace("T", " ")}
          </div>
        </div>
      </section>

      {/* 3. Live Local Git Diff & Immutable Audit Timeline */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          data-testid="work-item-local-git-diff"
          className="bg-bg-card rounded-xl border border-line p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-ink-mute inline-flex items-center gap-1">
              <GitCompare size={12} className="text-accent" /> 本地工作区 Git Diff 证据
            </span>
            <button
              type="button"
              disabled={gitLoading}
              data-testid="work-item-load-git-diff"
              onClick={() => void handleLoadLocalGitEvidence()}
              className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-line bg-bg-soft px-2 py-1 text-[10px] text-ink hover:border-accent disabled:opacity-50"
            >
              <RefreshCw size={10} className={gitLoading ? "animate-spin" : ""} />
              {gitLoading ? "读取中…" : "拉取本地 Diff"}
            </button>
          </div>
          {!gitStatus && !gitDiff ? (
            <p className="text-[11px] text-ink-mute">
              点击「拉取本地 Diff」按需查询本地 Runtime 授权工作区的 Git 变更与 Diff 摘要。
            </p>
          ) : gitStatus && !gitStatus.ok ? (
            <p className="text-[11px] text-warn">{gitStatus.error ?? "无法连接本地 Runtime"}</p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-ink-dim">
                <span>分支: {gitStatus?.branch ?? "-"}</span>
                <span>·</span>
                <span>{gitStatus?.clean ? "工作区干净" : `${gitStatus?.entries.length ?? 0} 项改动`}</span>
              </div>
              {gitDiff?.diffStat && (
                <pre className="max-h-24 overflow-auto rounded bg-bg-soft p-2 font-mono text-[10px] text-ink-dim whitespace-pre-wrap">
                  {gitDiff.diffStat}
                </pre>
              )}
              {gitDiff?.diffPreview && (
                <pre className="max-h-36 overflow-auto rounded border border-line/60 bg-bg-soft/70 p-2 font-mono text-[10px] text-ink whitespace-pre-wrap">
                  {gitDiff.diffPreview}
                </pre>
              )}
            </div>
          )}
        </div>

        <div
          data-testid="work-item-audit-timeline"
          className="bg-bg-card rounded-xl border border-line p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-ink-mute inline-flex items-center gap-1">
              <Clock size={12} className="text-accent" /> 字段级变更审计时间线
            </span>
            <span className="font-mono text-[10px] text-ink-mute">
              {itemAuditTimeline.length} 条记录
            </span>
          </div>
          {itemAuditTimeline.length === 0 ? (
            <p className="text-[11px] text-ink-mute">
              暂无该任务卡的字段变更审计事件；状态流转、审批或派发后将自动落账。
            </p>
          ) : (
            <ul className="max-h-48 overflow-y-auto divide-y divide-line/50 text-[11px]">
              {itemAuditTimeline.map((ev) => (
                <li key={ev.id} className="py-1.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-ink truncate">{ev.action}</div>
                    <div className="text-[10px] text-ink-mute truncate">
                      actor: {ev.actor_id} · {ev.category}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-ink-mute">
                    {ev.created_at.slice(0, 19).replace("T", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* RAG 向量定位 · 相似任务与可复用代码库 (pgvector 架构兼容) */}
      <section
        data-testid="work-item-rag-panel"
        className="bg-bg-card rounded-xl border border-line p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
              RAG 向量定位 · 相似任务与可复用代码
            </span>
            <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] text-accent">
              pgvector · {vectorDimension}D
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="向量维度"
              data-testid="work-item-rag-dimension"
              value={vectorDimension}
              onChange={(e) => setVectorDimension(Number(e.target.value) as VectorDimension)}
              className="h-6 rounded border border-line bg-bg-soft px-1.5 font-mono text-[10px] text-ink"
            >
              {SUPPORTED_VECTOR_DIMENSIONS.map((d) => (
                <option key={d} value={d}>
                  {d} 维
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="work-item-rag-add-toggle"
              onClick={() => setAddingRagAsset((v) => !v)}
              className="rounded border border-line px-2 py-0.5 text-[10px] text-ink-dim hover:border-accent hover:text-ink cursor-pointer"
            >
              {addingRagAsset ? "收起录入" : "+ 录入可复用代码"}
            </button>
          </div>
        </div>

        {addingRagAsset && (
          <div className="rounded-lg border border-line bg-bg-soft/50 p-3 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={ragTitle}
                onChange={(e) => setRagTitle(e.target.value)}
                placeholder="代码片段名称（如 JWT 验签中间件）"
                data-testid="rag-asset-title"
                className="h-7 rounded border border-line bg-bg-card px-2 text-xs text-ink"
              />
              <input
                type="text"
                value={ragLang}
                onChange={(e) => setRagLang(e.target.value)}
                placeholder="语言（typescript / rust）"
                className="h-7 rounded border border-line bg-bg-card px-2 text-xs text-ink"
              />
              <input
                type="text"
                value={ragFilePath}
                onChange={(e) => setRagFilePath(e.target.value)}
                placeholder="文件路径（可选）"
                className="h-7 rounded border border-line bg-bg-card px-2 font-mono text-xs text-ink"
              />
            </div>
            <textarea
              value={ragSnippet}
              onChange={(e) => setRagSnippet(e.target.value)}
              rows={3}
              placeholder="粘贴可复用代码片段或接口约束..."
              data-testid="rag-asset-snippet"
              className="w-full rounded border border-line bg-bg-card p-2 font-mono text-[11px] text-ink"
            />
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="rag-asset-submit"
                disabled={!ragTitle.trim() || !ragSnippet.trim()}
                onClick={() => {
                  addCodeAsset({
                    title: ragTitle,
                    language: ragLang,
                    filePath: ragFilePath,
                    branchName: item.branch_name ?? undefined,
                    workItemId: item.id,
                    workItemKey: item.key,
                    snippet: ragSnippet,
                    tags: item.labels,
                    verified: item.status === "done" || item.status === "review",
                  });
                  setRagTitle("");
                  setRagFilePath("");
                  setRagSnippet("");
                  setAddingRagAsset(false);
                }}
                className="rounded bg-accent px-2.5 py-1 text-[10px] font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50 cursor-pointer"
              >
                计算向量并存入 RAG 库
              </button>
            </div>
          </div>
        )}

        {reusedNotice && (
          <div className="rounded border border-ok/30 bg-ok/10 px-2.5 py-1 text-[11px] text-ok">
            {reusedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
              相似历史任务 ({ragContext.similarTasks.length})
            </div>
            {ragContext.similarTasks.length === 0 ? (
              <p className="text-ink-mute">暂无相似历史任务记录。</p>
            ) : (
              <ul className="space-y-1">
                {ragContext.similarTasks.map((m) => (
                  <li
                    key={m.item.id}
                    className="flex items-center justify-between gap-2 rounded border border-line/60 bg-bg-soft/40 px-2 py-1"
                  >
                    <Link
                      href={`/work-item/${encodeURIComponent(m.item.id)}`}
                      className="truncate text-ink hover:text-accent"
                    >
                      <span className="font-mono text-ink-mute mr-1">{m.item.key}</span>
                      {m.item.title}
                    </Link>
                    <span className="shrink-0 font-mono text-[10px] text-accent">
                      {Math.round(m.similarity * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
              可复用代码片段 ({ragContext.reusableAssets.length})
            </div>
            {ragContext.reusableAssets.length === 0 ? (
              <p className="text-ink-mute">
                暂无匹配片段；点击右上角「+ 录入可复用代码」沉淀资产。
              </p>
            ) : (
              <ul className="space-y-1">
                {ragContext.reusableAssets.map((r) => (
                  <li
                    key={r.asset.id}
                    className="flex items-center justify-between gap-2 rounded border border-line/60 bg-bg-soft/40 px-2 py-1"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">
                        {r.asset.title}
                        <span className="ml-1.5 font-mono text-[10px] text-ink-mute">
                          ({r.asset.language} · 复用 {r.asset.reuseCount} 次)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] text-accent">
                        {Math.round(r.similarity * 100)}%
                      </span>
                      <button
                        type="button"
                        data-testid={`rag-reuse-${r.asset.id}`}
                        onClick={() => {
                          recordCodeReuse(r.asset.id);
                          setReusedNotice(
                            `已标记复用「${r.asset.title}」，将在下次 LangGraph Agent 执行时注入参考上下文`,
                          );
                        }}
                        className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/20 cursor-pointer"
                      >
                        复用
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
