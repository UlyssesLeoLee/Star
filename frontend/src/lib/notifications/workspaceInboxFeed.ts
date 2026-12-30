// SPDX-License-Identifier: MIT OR Apache-2.0

import type {
  AuditEvent,
  Comment as StoreComment,
  Notification as StoreNotification,
  PullRequest,
  WorkItem,
} from "@/types/ids";
import type { Notification as ApiNotification } from "@/types/notifications";
import type { LangGraphThreadRecord } from "@/lib/langgraph/starLangGraphOrchestrator";

export type InboxEntryCategory = "review" | "mention" | "audit" | "comment" | "notice";

export type InboxEntrySource =
  | "real_api"
  | "cloud_inbox"
  | "workspace_task"
  | "workspace_pr"
  | "workspace_notif"
  | "workspace_audit"
  | "workspace_comment"
  | "langgraph_interrupt";

export interface CloudInboxApiItem {
  id: string;
  actorId: string;
  type: "mention" | "audit";
  title: string;
  body: string;
  source?: string;
  read: boolean;
  createdAt: string;
}

export interface UnifiedInboxEntry {
  id: string;
  source: InboxEntrySource;
  category: InboxEntryCategory;
  subject: string;
  body: string;
  actorLabel: string;
  sourceTag: string;
  read: boolean;
  createdAt: string;
  href?: string;
  externalHref?: boolean;
  /** Original /api/v1 notification when source === "real_api" */
  rawApiNotification?: ApiNotification;
  /** Linked WorkItem id when actionable directly in Inbox */
  workItemId?: string;
  workItemStatus?: WorkItem["status"];
  /** Original store notification id when source === "workspace_notif" */
  storeNotificationId?: string;
  /** Interrupted internal LangGraph thread id when human approval is required */
  langGraphThreadId?: string;
}

export function classifyRealApiNotification(n: ApiNotification): InboxEntryCategory {
  const text = `${n.kind} ${n.subject} ${n.body}`;
  if (/review|评审|PR\b|approval|审批|blocked|阻塞/i.test(text)) return "review";
  if (/mention|@我|@/i.test(n.kind)) return "mention";
  if (/audit|审计|security|policy/i.test(n.kind)) return "audit";
  if (/comment|评论/i.test(text)) return "comment";
  return "notice";
}

export function mapRealApiNotifications(items: ReadonlyArray<ApiNotification>): UnifiedInboxEntry[] {
  return items.map((n) => ({
    id: n.id,
    source: "real_api",
    category: classifyRealApiNotification(n),
    subject: n.subject,
    body: n.body,
    actorLabel: n.actor_name || n.actor_id || "系统",
    sourceTag: n.kind || "notification",
    read: n.read,
    createdAt: n.created_at,
    href: n.subject_url ?? undefined,
    externalHref: Boolean(n.subject_url && /^https?:\/\//i.test(n.subject_url)),
    rawApiNotification: n,
  }));
}

export interface BuildWorkspaceInboxInput {
  cloudItems: ReadonlyArray<CloudInboxApiItem>;
  workItems: ReadonlyArray<WorkItem>;
  pullRequests: ReadonlyArray<PullRequest>;
  notifications: ReadonlyArray<StoreNotification>;
  auditEvents: ReadonlyArray<AuditEvent>;
  comments: ReadonlyArray<StoreComment>;
  localReadIds: ReadonlySet<string>;
  interruptedThreads?: ReadonlyArray<LangGraphThreadRecord>;
}

/**
 * Builds a deterministic, zero-mock actionable inbox feed from authenticated
 * `/api/inbox` items plus live workspace state (blocked/review tasks, PR issues,
 * workspace notifications, audit trail, and comments).
 */
export function buildWorkspaceInboxFeed(input: BuildWorkspaceInboxInput): UnifiedInboxEntry[] {
  const entries: UnifiedInboxEntry[] = [];

  // 1. Authenticated /api/inbox items (@me mentions + audit records)
  for (const item of input.cloudItems) {
    entries.push({
      id: item.id,
      source: "cloud_inbox",
      category: item.type === "audit" ? "audit" : "mention",
      subject: item.title,
      body: item.body || "暂无补充说明",
      actorLabel: item.source || "收件箱",
      sourceTag: item.type === "audit" ? "审计" : "@提及",
      read: item.read,
      createdAt: item.createdAt,
    });
  }

  // 1b. Interrupted internal LangGraph human_gate threads (actionable approval & resume)
  const interruptedThreadIds = new Set<string>();
  for (const thread of input.interruptedThreads ?? []) {
    if (thread.status !== "interrupted") continue;
    interruptedThreadIds.add(thread.threadId);
    const entryId = `lg-thread-${thread.threadId}`;
    entries.push({
      id: entryId,
      source: "langgraph_interrupt",
      category: "review",
      subject: `[LangGraph 待审批] ${thread.name}`,
      body:
        thread.interruptReason ||
        `LangGraph 线程 ${thread.threadId} 在节点 ${thread.activeNodeId} 挂起，等待独立人工批准后继续执行。`,
      actorLabel: thread.executorActorId,
      sourceTag: `LangGraph · ${thread.governanceProfile}`,
      read: input.localReadIds.has(entryId),
      createdAt: thread.updatedAt || thread.createdAt,
      href: thread.workItemId
        ? `/work-item/${encodeURIComponent(thread.workItemId)}`
        : thread.canvasId
          ? `/canvas/${encodeURIComponent(thread.canvasId)}`
          : "/agents",
      workItemId: thread.workItemId,
      langGraphThreadId: thread.threadId,
    });
  }

  // 2. Actionable blocked / review WorkItems (live workspace blockers & approvals)
  for (const wi of input.workItems) {
    if (wi.status !== "blocked" && wi.status !== "review") continue;
    const entryId = `ws-task-${wi.id}`;
    const isBlocked = wi.status === "blocked";
    entries.push({
      id: entryId,
      source: "workspace_task",
      category: "review",
      subject: `${isBlocked ? "[阻塞]" : "[待评审]"} ${wi.key} · ${wi.title}`,
      body:
        wi.description?.trim() ||
        (isBlocked
          ? "该任务当前处于阻塞状态，需要人工确认或解除依赖。"
          : "该任务已进入待评审阶段，请检查交付物并决定通过或退回。"),
      actorLabel: wi.assignee_id || wi.reporter_id || "工作区",
      sourceTag: isBlocked ? "阻塞任务" : "待评审",
      read: input.localReadIds.has(entryId),
      createdAt: wi.updated_at || wi.created_at,
      href: `/work-item/${encodeURIComponent(wi.id)}`,
      workItemId: wi.id,
      workItemStatus: wi.status,
    });
  }

  // 3. Actionable Pull Requests (CI failed / review required)
  for (const pr of input.pullRequests) {
    if (pr.status !== "ci_failed" && pr.status !== "review_required") continue;
    const entryId = `ws-pr-${pr.id}`;
    entries.push({
      id: entryId,
      source: "workspace_pr",
      category: "review",
      subject: `PR #${pr.number} · ${pr.title}`,
      body: `分支 ${pr.source_branch} → ${pr.target_branch}，当前状态：${pr.status}（CI: ${pr.ci_state}）。`,
      actorLabel: pr.author_id || "Git",
      sourceTag: pr.status === "ci_failed" ? "CI 失败" : "PR 待审",
      read: input.localReadIds.has(entryId),
      createdAt: pr.created_at,
      href: "/git",
    });
  }

  // 4. Local workspace notifications
  for (const n of input.notifications) {
    if (n.ref_kind === "langgraph_thread" && n.ref_id && interruptedThreadIds.has(n.ref_id)) {
      continue;
    }
    const entryId = `ws-notif-${n.id}`;
    const raw = n as StoreNotification & { title?: string };
    const subj = n.subject || raw.title || "工作区通知";
    const isRead = n.status === "read" || input.localReadIds.has(entryId);
    const kindStr = String(n.kind ?? "");
    const cat: InboxEntryCategory = /mention|feedback_question/i.test(kindStr)
      ? "mention"
      : /policy_violation|audit/i.test(kindStr)
        ? "audit"
        : /review|approval|ci_failed|merge_conflict|decision/i.test(kindStr)
          ? "review"
          : /comment/i.test(kindStr)
            ? "comment"
            : "notice";
    entries.push({
      id: entryId,
      source: "workspace_notif",
      category: cat,
      subject: subj,
      body: n.body || subj,
      actorLabel: "工作区事件",
      sourceTag: kindStr || "通知",
      read: isRead,
      createdAt: n.created_at || new Date(0).toISOString(),
      href:
        n.ref_kind === "work_item" && n.ref_id
          ? `/work-item/${encodeURIComponent(n.ref_id)}`
          : undefined,
      storeNotificationId: n.id,
    });
  }

  // 5. Workspace audit trail
  for (const ev of input.auditEvents.slice(0, 50)) {
    const entryId = `ws-audit-${ev.id}`;
    const createdAt = (ev as AuditEvent & { created_at?: string }).created_at || new Date(0).toISOString();
    entries.push({
      id: entryId,
      source: "workspace_audit",
      category: "audit",
      subject: `[审计] ${ev.action}`,
      body: `分类：${ev.category}${ev.target_kind ? ` · 目标：${ev.target_kind}/${ev.target_id ?? ""}` : ""}`,
      actorLabel: ev.actor_id || "系统",
      sourceTag: String(ev.category || "audit"),
      read: input.localReadIds.has(entryId),
      createdAt,
    });
  }

  // 6. Workspace comments
  for (const c of input.comments.slice(0, 50)) {
    const entryId = `ws-comment-${c.id}`;
    const isMention = (c.mentions?.length ?? 0) > 0 || /@\w+/.test(c.body);
    entries.push({
      id: entryId,
      source: "workspace_comment",
      category: isMention ? "mention" : "comment",
      subject: isMention ? `评论提及 · ${c.target_kind}` : `新评论 · ${c.target_kind}`,
      body: c.body,
      actorLabel: c.author_id || "成员",
      sourceTag: isMention ? "@提及" : "评论",
      read: input.localReadIds.has(entryId),
      createdAt: c.created_at,
      href:
        c.target_kind === "work_item"
          ? `/work-item/${encodeURIComponent(c.target_id)}`
          : undefined,
    });
  }

  // Sort newest first deterministically
  return entries.sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    if (tb !== ta) return tb - ta;
    return a.id.localeCompare(b.id);
  });
}
