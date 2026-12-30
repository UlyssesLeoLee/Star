// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

// =====================================================================
// /inbox — 统一可操作收件箱 (Actionable Unified Inbox)
//   模式 A (real-mode 开启): 直连 /api/v1/notifications，保留完整 fail-closed、
//     乐观回滚、未确认写入核对、401/403 清除与跨标签 storage 退役语义。
//   模式 B (常规云端 / 本地模式): 接入已鉴权 /api/inbox (@我、审计、已读/未读、
//     一键全部已读、新建提醒) + 实时聚合工作区真实状态 (阻塞/待评审任务卡、
//     异常 PR、工作区通知、审计事件、评论与协作冲突)，零 mock 数据。
// =====================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Inbox as InboxIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { clsx } from "clsx";
import { getRealModeState } from "@/mocks/real-mode";
import {
  listNotifications,
  markRead,
  markUnread,
  NotificationsApiError,
} from "@/lib/notifications/notificationsApi";
import type { Notification } from "@/types/notifications";
import {
  buildWorkspaceInboxFeed,
  mapRealApiNotifications,
  type CloudInboxApiItem,
  type InboxEntryCategory,
  type UnifiedInboxEntry,
} from "@/lib/notifications/workspaceInboxFeed";
import {
  StatusNotice,
  inferNoticeState,
  type NoticeState,
} from "@/components/status/StatusNotice";
import { useTranslation } from "@/lib/i18n";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";
import { useStore } from "@/lib/store";
import {
  resolveCurrentHumanApproverId,
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";

type Category = "all" | "unread" | "review" | "mention" | "audit" | "comment" | "notice";
const CATEGORY_IDS: readonly Category[] = [
  "all",
  "unread",
  "review",
  "mention",
  "audit",
  "comment",
  "notice",
] as const;

const TYPE_TO_CATEGORY: Record<string, Category> = {
  all: "all",
  unread: "unread",
  review: "review",
  mention: "mention",
  audit: "audit",
  comment: "comment",
  notice: "notice",
  feedback: "notice",
  context: "notice",
  search: "all",
  chat: "all",
};

const LOCAL_READ_STORAGE_KEY = "star:inbox:local-read:v1";

function loadLocalReadIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(LOCAL_READ_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalReadIds(ids: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_READ_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // Ignore storage quota errors
  }
}

function resolveInitialCategory(): Category {
  if (typeof window === "undefined") return "all";
  const typeParam = new URLSearchParams(window.location.search).get("type")?.toLowerCase() ?? "";
  return TYPE_TO_CATEGORY[typeParam] ?? "all";
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/** created_at → 紧凑相对时间 */
function relativeTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) return "";
  const diffMs = date.getTime() - Date.now();
  const abs = Math.abs(diffMs);
  const locale = language === "ja" ? "ja" : language === "en" ? "en" : "zh-CN";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 60_000) return rtf.format(Math.round(diffMs / 1_000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diffMs / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diffMs / 3_600_000), "hour");
  if (abs < 7 * 86_400_000) return rtf.format(Math.round(diffMs / 86_400_000), "day");
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

type LoadState = "loading" | "ready" | "error" | "configuration-changed";
type InboxChannel = "real_api" | "workspace";

const REAL_MODE_STORAGE_KEYS = new Set(["real_api_key", "real_api_base", "use_real_api"]);

export default function InboxPage() {
  const { t, tx, language } = useTranslation();

  // Workspace live data (zero mock — real user state)
  const workItems = useStore((s) => s.workItems);
  const pullRequests = useStore((s) => s.pullRequests);
  const storeNotifications = useStore((s) => s.notifications);
  const auditEvents = useStore((s) => s.auditEvents);
  const storeComments = useStore((s) => s.comments);
  const markStoreNotificationRead = useStore((s) => s.markNotificationRead);
  const transitionWorkItem = useStore((s) => s.transitionWorkItem);

  const exclusionConflicts = useCollaborationCoordinator((s) => s.conflicts);
  const resolveExclusionConflict = useCollaborationCoordinator((s) => s.resolveConflict);
  const unreadExclusionConflicts = useMemo(
    () => exclusionConflicts.filter((c) => c.status === "unread"),
    [exclusionConflicts],
  );

  const langGraphThreads = useLangGraphRuntimeStore((s) => s.threads);
  const interruptedLangGraphThreads = useMemo(
    () => Object.values(langGraphThreads).filter((t) => t.status === "interrupted"),
    [langGraphThreads],
  );
  const [lgActionNotice, setLgActionNotice] = useState<string | null>(null);

  const handleLangGraphDecision = async (threadId: string, decision: "approve" | "reject") => {
    setLgActionNotice(null);
    const res = await resumeStarLangGraphThread(threadId, {
      decision,
      approverId: resolveCurrentHumanApproverId(),
      reason: decision === "reject" ? "收件箱人工审批驳回" : undefined,
    });
    if (!res.ok) {
      setLgActionNotice(res.error ?? "LangGraph 审批操作失败");
      return;
    }
    setLgActionNotice(
      decision === "approve"
        ? `已批准并恢复 LangGraph 线程（${res.thread?.status ?? "completed"}）`
        : "已驳回并暂停 LangGraph 线程",
    );
  };

  const [channel, setChannel] = useState<InboxChannel>(() =>
    getRealModeState().enabled ? "real_api" : "workspace",
  );
  const [realNotifs, setRealNotifs] = useState<ReadonlyArray<Notification>>([]);
  const [cloudItems, setCloudItems] = useState<ReadonlyArray<CloudInboxApiItem>>([]);
  const [cloudAuthed, setCloudAuthed] = useState(false);
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => loadLocalReadIds());

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<unknown>(null);
  const [activeCategory, setActiveCategory] = useState<Category>(resolveInitialCategory);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [writeUnconfirmed, setWriteUnconfirmed] = useState(false);
  const [snapshotRead, setSnapshotRead] = useState(false);

  // Inline composer for creating a real @mention / audit reminder
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeType, setComposeType] = useState<"mention" | "audit">("mention");
  const [composeTitle, setComposeTitle] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeSubmitting, setComposeSubmitting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    setActiveCategory(resolveInitialCategory());
  }, []);

  // Hardened concurrency guards for real-mode /api/v1/notifications
  const requestGeneration = useRef(0);
  const mutationAdmission = useRef(false);
  const unconfirmedWrite = useRef(false);
  const pendingToggleIds = useRef(new Set<string>());
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());

  const markUnconfirmed = useCallback(() => {
    mutationAdmission.current = false;
    unconfirmedWrite.current = true;
    setWriteUnconfirmed(true);
    setSnapshotRead(false);
  }, []);

  const load = useCallback(async () => {
    mutationAdmission.current = false;
    const generation = ++requestGeneration.current;
    pendingToggleIds.current.clear();
    setPendingIds(new Set());
    setRealNotifs([]);
    setLoadState("loading");
    setLoadError(null);
    setSnapshotRead(false);

    if (getRealModeState().enabled) {
      setChannel("real_api");
      setSelectedId(null);
      try {
        const data = await listNotifications({ limit: 200 });
        if (generation !== requestGeneration.current) return;
        mutationAdmission.current = !unconfirmedWrite.current;
        setSnapshotRead(unconfirmedWrite.current);
        setRealNotifs(data);
        setLoadState("ready");
        setSelectedId((prev) =>
          prev && data.some((n) => n.id === prev) ? prev : (data[0]?.id ?? null),
        );
      } catch (err) {
        if (generation !== requestGeneration.current) return;
        mutationAdmission.current = false;
        setRealNotifs([]);
        setSelectedId(null);
        setLoadError(err);
        setLoadState("error");
      }
      return;
    }

    // Standard Cloud / Local STAR session: fetch authenticated /api/inbox + aggregate real workspace events
    setChannel("workspace");
    try {
      const res = await fetch("/api/inbox?filter=all&limit=100", {
        method: "GET",
        credentials: "include",
      });
      if (generation !== requestGeneration.current) return;
      if (res.ok) {
        const json = (await res.json()) as { items?: CloudInboxApiItem[] };
        setCloudItems(Array.isArray(json.items) ? json.items : []);
        setCloudAuthed(true);
      } else {
        setCloudItems([]);
        setCloudAuthed(false);
      }
    } catch {
      if (generation !== requestGeneration.current) return;
      setCloudItems([]);
      setCloudAuthed(false);
    }

    if (generation !== requestGeneration.current) return;
    mutationAdmission.current = true;
    setLoadState("ready");
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && !REAL_MODE_STORAGE_KEYS.has(event.key)) return;
      if (event.storageArea) {
        try {
          if (event.storageArea !== window.localStorage) return;
        } catch {
          // Retire the view rather than trusting inaccessible storage.
        }
      }
      mutationAdmission.current = false;
      requestGeneration.current += 1;
      if (pendingToggleIds.current.size > 0) markUnconfirmed();
      pendingToggleIds.current.clear();
      setPendingIds(new Set());
      setRealNotifs([]);
      setSelectedId(null);
      setSnapshotRead(false);
      setLoadError(null);
      setLoadState("configuration-changed");
    };
    window.addEventListener("storage", onStorage);
    void load();
    return () => {
      window.removeEventListener("storage", onStorage);
      mutationAdmission.current = false;
      requestGeneration.current += 1;
      pendingToggleIds.current.clear();
    };
  }, [load, markUnconfirmed]);

  const entries: ReadonlyArray<UnifiedInboxEntry> = useMemo(() => {
    if (channel === "real_api") {
      return mapRealApiNotifications(realNotifs);
    }
    return buildWorkspaceInboxFeed({
      cloudItems,
      workItems,
      pullRequests,
      notifications: storeNotifications,
      auditEvents,
      comments: storeComments,
      localReadIds,
      interruptedThreads: interruptedLangGraphThreads,
    });
  }, [
    auditEvents,
    channel,
    cloudItems,
    interruptedLangGraphThreads,
    localReadIds,
    pullRequests,
    realNotifs,
    storeComments,
    storeNotifications,
    workItems,
  ]);

  const reconcile = () => {
    if (pendingToggleIds.current.size === 0) void load();
  };

  // Toggle read/unread across all entry sources
  const toggleEntryRead = async (entry: UnifiedInboxEntry) => {
    if (loadState !== "ready") return;

    if (entry.source === "real_api" && entry.rawApiNotification) {
      const n = entry.rawApiNotification;
      if (!mutationAdmission.current || pendingToggleIds.current.has(n.id)) return;
      const generation = requestGeneration.current;
      pendingToggleIds.current.add(n.id);
      setPendingIds(new Set(pendingToggleIds.current));
      const nextRead = !n.read;
      setRealNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: nextRead } : x)));
      try {
        const updated = nextRead ? await markRead(n.id) : await markUnread(n.id);
        if (generation !== requestGeneration.current) return;
        setRealNotifs((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, read: updated.read } : x)),
        );
      } catch (err) {
        if (generation !== requestGeneration.current) return;
        if (err instanceof NotificationsApiError && err.code === "unauthorized") {
          mutationAdmission.current = false;
          requestGeneration.current += 1;
          if (pendingToggleIds.current.size > 1) markUnconfirmed();
          pendingToggleIds.current.clear();
          setPendingIds(new Set());
          setRealNotifs([]);
          setSelectedId(null);
          setSnapshotRead(false);
          setLoadError(err);
          setLoadState("error");
          return;
        }
        markUnconfirmed();
        setRealNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: n.read } : x)));
      } finally {
        if (generation === requestGeneration.current) {
          pendingToggleIds.current.delete(n.id);
          setPendingIds(new Set(pendingToggleIds.current));
        }
      }
      return;
    }

    if (entry.source === "cloud_inbox") {
      const nextRead = !entry.read;
      setCloudItems((prev) => prev.map((x) => (x.id === entry.id ? { ...x, read: nextRead } : x)));
      try {
        const res = await fetch("/api/inbox", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: nextRead ? "mark_read" : "mark_unread", id: entry.id }),
        });
        if (!res.ok) {
          setCloudItems((prev) => prev.map((x) => (x.id === entry.id ? { ...x, read: entry.read } : x)));
        }
      } catch {
        setCloudItems((prev) => prev.map((x) => (x.id === entry.id ? { ...x, read: entry.read } : x)));
      }
      return;
    }

    // Workspace-derived entries
    const nextSet = new Set(localReadIds);
    if (entry.read) {
      nextSet.delete(entry.id);
    } else {
      nextSet.add(entry.id);
      if (entry.storeNotificationId) {
        markStoreNotificationRead(entry.storeNotificationId);
      }
    }
    setLocalReadIds(nextSet);
    saveLocalReadIds(nextSet);
  };

  const handleDeleteCloudEntry = async (entry: UnifiedInboxEntry) => {
    if (entry.source !== "cloud_inbox") return;
    setCloudItems((prev) => prev.filter((x) => x.id !== entry.id));
    if (selectedId === entry.id) setSelectedId(null);
    try {
      await fetch("/api/inbox", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id: entry.id }),
      });
    } catch {
      void load();
    }
  };

  const handleMarkAllRead = async () => {
    if (loadState !== "ready") return;
    if (channel === "real_api") {
      const unreadReal = realNotifs.filter((n) => !n.read);
      for (const n of unreadReal) {
        await toggleEntryRead({
          id: n.id,
          source: "real_api",
          category: "notice",
          subject: n.subject,
          body: n.body,
          actorLabel: "",
          sourceTag: "",
          read: n.read,
          createdAt: n.created_at,
          rawApiNotification: n,
        });
      }
      return;
    }

    if (cloudAuthed && cloudItems.some((c) => !c.read)) {
      setCloudItems((prev) => prev.map((x) => ({ ...x, read: true })));
      try {
        await fetch("/api/inbox", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark_all_read" }),
        });
      } catch {
        // Keep best-effort local sync
      }
    }

    const nextSet = new Set(localReadIds);
    for (const e of entries) {
      if (e.source !== "cloud_inbox") {
        nextSet.add(e.id);
        if (e.storeNotificationId) markStoreNotificationRead(e.storeNotificationId);
      }
    }
    setLocalReadIds(nextSet);
    saveLocalReadIds(nextSet);
    setActionFeedback("已全部标为已读");
    window.setTimeout(() => setActionFeedback(null), 2000);
  };

  const handleCreateItem = async () => {
    const title = composeTitle.trim();
    if (!title || composeSubmitting) return;
    setComposeSubmitting(true);
    setActionFeedback(null);
    try {
      if (cloudAuthed) {
        const res = await fetch("/api/inbox", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            type: composeType,
            title,
            body: composeBody.trim(),
            source: "inbox",
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { item?: CloudInboxApiItem };
          if (data.item) {
            setCloudItems((prev) => [data.item!, ...prev]);
            setSelectedId(data.item.id);
          }
          setComposeTitle("");
          setComposeBody("");
          setComposeOpen(false);
          setActionFeedback("已记录到云端收件箱");
          window.setTimeout(() => setActionFeedback(null), 2000);
          return;
        }
      }
      // Fallback for offline/unauthenticated local workspace: append real notification to local store
      const now = new Date().toISOString();
      const newId = `notif-${globalThis.crypto.randomUUID()}`;
      useStore.setState((s) => ({
        notifications: [
          {
            id: newId,
            tenant_id: s.projects[0]?.tenant_id ?? "ten-local",
            recipient_id: s.identities[0]?.id ?? "usr-001",
            kind: composeType === "audit" ? "policy_violation" : "feedback_question",
            channel: "inbox",
            status: "delivered",
            subject: title,
            body: composeBody.trim() || title,
            created_at: now,
          },
          ...s.notifications,
        ],
      }));
      setSelectedId(`ws-notif-${newId}`);
      setComposeTitle("");
      setComposeBody("");
      setComposeOpen(false);
      setActionFeedback("已记录到本地工作区收件箱");
      window.setTimeout(() => setActionFeedback(null), 2000);
    } finally {
      setComposeSubmitting(false);
    }
  };

  const categoryUnavailableReason = (cat: Category): string | null => {
    // Only legacy real-mode /api/v1/notifications lacks dedicated mention/audit categories
    if (channel !== "real_api") return null;
    if (cat === "mention") return t.inbox.categoryMentionHint;
    if (cat === "audit") return t.inbox.categoryAuditHint;
    return null;
  };

  const categoryLabel = (cat: Category | InboxEntryCategory): string => {
    switch (cat) {
      case "unread": return t.inbox.categoryUnread;
      case "review": return t.inbox.categoryReview;
      case "mention": return channel === "real_api" ? t.inbox.categoryMentionUnavailable : "@我";
      case "audit": return channel === "real_api" ? t.inbox.categoryAuditUnavailable : "审计";
      case "comment": return t.inbox.categoryComment;
      case "notice": return t.inbox.categoryNotice;
      default: return t.inbox.categoryAll;
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<Category, number> = {
      all: entries.length,
      unread: 0,
      review: 0,
      mention: 0,
      audit: 0,
      comment: 0,
      notice: 0,
    };
    for (const e of entries) {
      if (!e.read) counts.unread += 1;
      counts[e.category] += 1;
    }
    return counts;
  }, [entries]);

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (activeCategory === "unread" && e.read) return false;
      if (activeCategory !== "all" && activeCategory !== "unread" && e.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        e.subject.toLowerCase().includes(q) ||
        e.body.toLowerCase().includes(q) ||
        e.actorLabel.toLowerCase().includes(q) ||
        e.sourceTag.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, entries, searchQuery]);

  const unread = categoryCounts.unread;
  const selected = entries.find((e) => e.id === selectedId) ?? visible[0] ?? null;

  // Notice states (loading / config-changed / real-mode error / honest empty)
  let notice: { state: NoticeState; title: string; hint: string } | null = null;
  if (loadState === "loading") {
    notice = { state: "loading", title: t.inbox.loadingTitle, hint: t.inbox.loadingHint };
  } else if (loadState === "configuration-changed") {
    const hint = language === "ja"
      ? "通知接続の設定が変更されました。設定を確認してから再試行してください。"
      : language === "en"
        ? "Notification connection settings changed. Check them and retry."
        : "通知连接设置已变化，请确认设置后重试。";
    notice = { state: "disconnected", title: t.inbox.disconnectedTitle, hint };
  } else if (loadState === "error") {
    const inferred =
      loadError instanceof NotificationsApiError && loadError.code === "unauthorized"
        ? "unauthorized"
        : inferNoticeState(loadError);
    if (inferred === "unauthorized") {
      notice = { state: "unauthorized", title: t.inbox.unauthorizedTitle, hint: t.inbox.unauthorizedHint };
    } else if (inferred === "disconnected") {
      notice = { state: "disconnected", title: t.inbox.disconnectedTitle, hint: t.inbox.disconnectedHint };
    } else {
      notice = { state: "failed", title: t.inbox.loadFailedTitle, hint: t.inbox.loadFailedHint };
    }
  } else if (entries.length === 0) {
    notice = {
      state: "empty",
      title: t.inbox.emptyTitle,
      hint:
        channel === "workspace"
          ? "当前没有待处理的阻塞任务、评审请求或未读通知。有新的 @提及、审计记录、任务阻塞或评审时会自动出现在这里。"
          : t.inbox.emptyHint,
    };
  }

  const badgeClassFor = (cat: InboxEntryCategory) => {
    switch (cat) {
      case "review":
        return "bg-accent/10 text-accent border-accent/40";
      case "mention":
        return "bg-purple-500/10 text-purple-300 border-purple-500/40";
      case "audit":
        return "bg-warn/10 text-warn border-warn/40";
      case "comment":
        return "bg-info/10 text-info border-info/40";
      default:
        return "bg-bg-soft text-ink-dim border-line";
    }
  };

  return (
    <div className="flex h-full flex-col bg-bg" data-testid="inbox-page">
      {/* Header */}
      <header className="border-b-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-ink-dim">{t.inbox.global}</span>
          <span className="text-ink-dim">/</span>
          <h1 className="font-black text-ink">{t.pageTitles["/inbox"].title}</h1>
          {loadState === "ready" && (
            <span className="anime-hud-tag" data-testid="inbox-unread-count">
              {unread}
            </span>
          )}
          <span
            data-testid="inbox-source-badge"
            className="rounded border border-line bg-bg-soft px-2 py-0.5 font-mono text-[10px] text-ink-mute"
          >
            {channel === "real_api"
              ? "通知服务 /api/v1"
              : cloudAuthed
                ? "云端收件箱 · 工作区联动"
                : "本地工作区收件箱"}
          </span>
          {actionFeedback && (
            <span className="text-xs font-medium text-ok">{actionFeedback}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-ink-mute" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索消息、任务或来源…"
              data-testid="inbox-search-input"
              className="h-7 w-48 sm:w-56 rounded-lg border border-line bg-bg-soft pl-7 pr-2 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          {channel === "workspace" && (
            <button
              type="button"
              onClick={() => setComposeOpen((v) => !v)}
              data-testid="inbox-compose-toggle"
              className="cursor-pointer inline-flex h-7 items-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 text-xs font-semibold text-accent hover:bg-accent/20"
            >
              <Plus size={12} /> 新建提醒
            </button>
          )}

          {loadState === "ready" && unread > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={writeUnconfirmed}
              data-testid="inbox-mark-all-read"
              className="cursor-pointer inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 text-xs text-ink-dim hover:border-accent hover:text-ink disabled:opacity-40"
            >
              <CheckCheck size={12} /> 全部已读
            </button>
          )}

          <button
            type="button"
            onClick={() => void load()}
            data-testid="inbox-refresh"
            title="刷新收件箱"
            className="cursor-pointer inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-bg-soft px-2 text-xs text-ink-dim hover:border-accent hover:text-ink"
          >
            <RefreshCw size={12} className={loadState === "loading" ? "animate-spin" : ""} />
          </button>
        </div>
      </header>

      {/* Inline composer (Cloud / Workspace mode) */}
      {composeOpen && channel === "workspace" && (
        <div
          data-testid="inbox-compose-panel"
          className="border-b border-line bg-bg-card px-4 py-3 flex flex-wrap items-end gap-2"
        >
          <div className="space-y-1">
            <label className="text-[10px] text-ink-mute">类型</label>
            <select
              value={composeType}
              onChange={(e) => setComposeType(e.target.value as "mention" | "audit")}
              data-testid="inbox-compose-type"
              className="h-8 rounded-lg border border-line bg-bg-soft px-2 text-xs text-ink"
            >
              <option value="mention">@我 / 待办提醒</option>
              <option value="audit">审计 / 风险记录</option>
            </select>
          </div>
          <div className="flex-1 min-w-[200px] space-y-1">
            <label className="text-[10px] text-ink-mute">标题</label>
            <input
              type="text"
              value={composeTitle}
              onChange={(e) => setComposeTitle(e.target.value)}
              placeholder="例如：@我 确认 A2A 接口契约文档评审"
              data-testid="inbox-compose-title"
              className="h-8 w-full rounded-lg border border-line bg-bg-soft px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <div className="flex-1 min-w-[220px] space-y-1">
            <label className="text-[10px] text-ink-mute">补充说明（可选）</label>
            <input
              type="text"
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="详细上下文或处理要求…"
              data-testid="inbox-compose-body"
              className="h-8 w-full rounded-lg border border-line bg-bg-soft px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={!composeTitle.trim() || composeSubmitting}
            onClick={() => void handleCreateItem()}
            data-testid="inbox-compose-submit"
            className="cursor-pointer h-8 rounded-lg bg-accent px-3 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
          >
            {composeSubmitting ? "保存中…" : "发送"}
          </button>
          <button
            type="button"
            onClick={() => setComposeOpen(false)}
            aria-label="关闭新建面板"
            className="cursor-pointer h-8 rounded-lg border border-line px-2 text-ink-mute hover:text-ink"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Category tabs */}
      <div
        role="tablist"
        aria-label={t.pageTitles["/inbox"].title}
        data-testid="inbox-categories"
        className="border-b border-line bg-bg-card px-3 py-1 flex items-center gap-1.5 flex-wrap"
      >
        {CATEGORY_IDS.map((cat) => {
          const unavailableHint = categoryUnavailableReason(cat);
          const isUnavailable = unavailableHint !== null;
          const isActive = activeCategory === cat;
          const count = categoryCounts[cat];
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-disabled={isUnavailable}
              disabled={isUnavailable}
              title={unavailableHint ?? undefined}
              onClick={() => {
                if (isUnavailable) return;
                setActiveCategory((prev) => (cat !== "all" && prev === cat ? "all" : cat));
              }}
              data-testid={`inbox-category-${cat}`}
              data-active={isActive ? "true" : "false"}
              className={clsx(
                "ui-3d-tab px-3 py-2 text-sm border-b-2 -mb-px transition-all inline-flex items-center gap-1.5",
                isUnavailable
                  ? "border-transparent text-ink-mute opacity-60 cursor-not-allowed"
                  : isActive
                    ? "border-accent text-accent font-semibold cursor-pointer"
                    : "border-transparent text-ink-dim hover:text-ink cursor-pointer",
              )}
            >
              <span>{categoryLabel(cat)}</span>
              {!isUnavailable && loadState === "ready" && count > 0 && (
                <span className="rounded-full bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] text-ink-mute">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Multi-user Collaboration Conflicts banner */}
      {unreadExclusionConflicts.length > 0 && (
        <section
          data-testid="inbox-exclusion-conflicts"
          className="border-b border-warn/40 bg-warn/10 px-4 py-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-warn">
              多人协作冲突待裁决（{unreadExclusionConflicts.length}）
            </span>
            <Link href="/team" className="text-[11px] font-medium text-accent hover:underline">
              前往 Team 冲突控制台 →
            </Link>
          </div>
          <ul className="space-y-1.5">
            {unreadExclusionConflicts.map((c) => (
              <li
                key={c.conflictId}
                data-testid={`inbox-conflict-${c.conflictId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/30 bg-bg-card px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-ink">
                    {c.resourceKey} · #{c.conflictId}
                  </div>
                  <div className="text-[11px] text-ink-dim">
                    服务端 r{c.serverRevision.revision} ({c.serverRevision.actorName}) vs 并发提案 (
                    {c.incomingProposal.actorName}: {c.incomingProposal.summary})
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`inbox-resolve-conflict-${c.conflictId}`}
                  onClick={() => resolveExclusionConflict(c.conflictId, "keep_server")}
                  className="cursor-pointer rounded border border-warn/50 bg-warn/15 px-2 py-1 text-[11px] font-medium text-warn hover:bg-warn/25 shrink-0"
                >
                  保留服务端并标为已裁决
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Unconfirmed write reconciliation bar (real-mode safety) */}
      {loadState === "ready" && writeUnconfirmed && (
        <div className="space-y-2 border-b border-line p-3" data-testid="inbox-write-unconfirmed">
          <StatusNotice
            state="failed"
            title={
              language === "ja"
                ? "更新結果を確認できません"
                : language === "en"
                  ? "Update result unconfirmed"
                  : "写入结果待确认"
            }
            hint={
              snapshotRead
                ? language === "ja"
                  ? "現在のスナップショットを読み込みましたが、以前の更新はその後に完了する可能性があります。結果は未確認のため、更新は無効です。"
                  : language === "en"
                    ? "The current snapshot was read, but the earlier update may complete later. Its result remains unconfirmed and updates are disabled."
                    : "已读取当前快照，但此前写入可能在读取后才完成；结果仍未确认，写入暂不可用。"
                : language === "ja"
                  ? "表示のみ元に戻しました。サーバーで更新済みの可能性があります。現在のスナップショットを読んでも結果は未確認のままです。"
                  : language === "en"
                    ? "Only the displayed state was restored. The server may have applied the update. A snapshot cannot confirm its final result."
                    : "仅恢复了显示状态；服务端可能已完成写入。读取当前快照后，结果仍待确认。"
            }
          />
          <button
            type="button"
            onClick={reconcile}
            disabled={pendingIds.size > 0}
            data-testid="inbox-reconcile"
            className="btn cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg-soft disabled:opacity-50"
          >
            <RefreshCw size={12} />{" "}
            {language === "ja"
              ? "現在の状態を読み込む"
              : language === "en"
                ? "Read current snapshot"
                : "读取当前快照"}
          </button>
          {pendingIds.size > 0 && (
            <p className="text-xs text-ink-mute">
              {language === "ja"
                ? "他の更新が完了するまでお待ちください。"
                : language === "en"
                  ? "Waiting for other updates to finish."
                  : "正在等待其他更新结束。"}
            </p>
          )}
        </div>
      )}

      {/* Main Content */}
      {notice ? (
        <div className="flex flex-1 min-h-0 items-center justify-center p-4">
          <div className="w-full max-w-md space-y-3">
            <StatusNotice state={notice.state} title={notice.title} hint={notice.hint} />
            {loadState === "error" && loadError != null && (
              <p className="text-[10px] font-mono text-ink-mute break-all" data-testid="inbox-error-detail">
                {t.inbox.errorDetailLabel}: {errText(loadError)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {(loadState === "error" || loadState === "configuration-changed") && (
                <button
                  type="button"
                  onClick={() => void load()}
                  data-testid="inbox-retry"
                  className="btn cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg-soft"
                >
                  <RefreshCw size={12} /> {t.inbox.retry}
                </button>
              )}
              {notice.state === "empty" && channel === "workspace" && (
                <>
                  <button
                    type="button"
                    onClick={() => setComposeOpen(true)}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                  >
                    <Plus size={12} /> 新建提醒 / @提及
                  </button>
                  <Link
                    href="/kanban"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs text-ink-dim hover:border-accent hover:text-ink"
                  >
                    前往看板查看任务 →
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          {/* Message list */}
          <ul
            className="w-full md:w-96 shrink-0 border-b md:border-b-0 md:border-r border-line overflow-y-auto max-h-[45%] md:max-h-none [perspective:900px]"
            data-testid="inbox-list"
          >
            {visible.length === 0 ? (
              <li className="px-4 py-10 text-center text-xs text-ink-mute">
                <InboxIcon size={24} className="mx-auto mb-2 opacity-60" />
                {searchQuery.trim() ? "没有匹配当前搜索条件的消息" : t.inbox.emptyCategory}
              </li>
            ) : (
              visible.map((entry) => (
                <li
                  key={entry.id}
                  data-testid={`inbox-item-${entry.id}`}
                  onClick={() => setSelectedId(entry.id)}
                  className={clsx(
                    "px-4 py-3 border-b border-line/60 cursor-pointer transition-all duration-150",
                    selected?.id === entry.id
                      ? "bg-accent/5 border-l-2 border-l-accent shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_3px_0_0_var(--cel-ink)]"
                      : "hover:bg-bg-soft/60 hover:translate-x-0.5",
                    entry.read && "opacity-65",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={clsx(
                        "text-[10px] px-1.5 py-0.5 rounded border shrink-0",
                        badgeClassFor(entry.category),
                      )}
                    >
                      {categoryLabel(entry.category)}
                    </span>
                    <span className="font-mono text-xs font-semibold text-ink truncate flex-1">
                      {entry.subject}
                    </span>
                    {!entry.read && <span className="size-1.5 rounded-full bg-accent shrink-0" />}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-dim truncate">{entry.body}</span>
                    <span className="text-[10px] font-mono text-ink-mute shrink-0">
                      {relativeTime(entry.createdAt, language)}
                    </span>
                  </div>
                </li>
              ))
            )}
          </ul>

          {/* Detail panel */}
          <aside className="flex-1 min-w-0 overflow-y-auto p-4">
            {selected ? (
              <div data-testid="inbox-detail" className="card rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={clsx(
                      "text-[10px] px-1.5 py-0.5 rounded border",
                      badgeClassFor(selected.category),
                    )}
                  >
                    {categoryLabel(selected.category)}
                    {relativeTime(selected.createdAt, language)
                      ? ` · ${relativeTime(selected.createdAt, language)}`
                      : ""}
                  </span>
                  <span className="rounded bg-bg-soft px-1.5 py-0.5 font-mono text-[10px] text-ink-mute">
                    {selected.sourceTag}
                  </span>
                  <span className="font-mono text-xs text-ink-mute">
                    {selected.actorLabel
                      ? tx(t.inbox.fromActor, { name: selected.actorLabel })
                      : ""}
                  </span>
                </div>

                <h2 className="text-base font-bold text-ink">{selected.subject}</h2>
                <p className="text-sm text-ink-dim leading-relaxed whitespace-pre-wrap">
                  {selected.body}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  {selected.href &&
                    (selected.externalHref ? (
                      <a
                        href={selected.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="inbox-open-branch"
                        className="btn-primary cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
                      >
                        <ExternalLink size={12} /> {t.inbox.openInBranch}
                      </a>
                    ) : (
                      <Link
                        href={selected.href}
                        data-testid="inbox-open-branch"
                        className="btn-primary cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
                      >
                        <GitBranch size={12} />{" "}
                        {selected.workItemId ? "打开任务卡" : t.inbox.openInBranch}
                      </Link>
                    ))}

                  {/* Direct remediation actions for interrupted LangGraph human gates */}
                  {selected.langGraphThreadId && (
                    <>
                      <button
                        type="button"
                        data-testid="inbox-langgraph-approve"
                        onClick={() => void handleLangGraphDecision(selected.langGraphThreadId!, "approve")}
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-ok/40 bg-ok/15 px-3 py-1.5 text-xs font-semibold text-ok hover:bg-ok/25"
                      >
                        <CheckCircle2 size={12} /> 批准并继续 LangGraph
                      </button>
                      <button
                        type="button"
                        data-testid="inbox-langgraph-reject"
                        onClick={() => void handleLangGraphDecision(selected.langGraphThreadId!, "reject")}
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-err/40 bg-err/10 px-3 py-1.5 text-xs font-semibold text-err hover:bg-err/20"
                      >
                        驳回
                      </button>
                    </>
                  )}

                  {/* Direct remediation actions for blocked/review tasks */}
                  {selected.workItemId && selected.workItemStatus === "blocked" && (
                    <button
                      type="button"
                      data-testid="inbox-task-unblock"
                      onClick={() => transitionWorkItem(selected.workItemId!, "in_progress")}
                      className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                    >
                      解除阻塞 → 进行中
                    </button>
                  )}
                  {selected.workItemId && selected.workItemStatus === "review" && !selected.langGraphThreadId && (
                    <button
                      type="button"
                      data-testid="inbox-task-approve"
                      onClick={() => {
                        const linkedThread = interruptedLangGraphThreads.find(
                          (tr) => tr.workItemId === selected.workItemId,
                        );
                        if (linkedThread) {
                          void handleLangGraphDecision(linkedThread.threadId, "approve");
                        } else {
                          transitionWorkItem(selected.workItemId!, "done");
                        }
                      }}
                      className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-ok/40 bg-ok/15 px-3 py-1.5 text-xs font-semibold text-ok hover:bg-ok/25"
                    >
                      评审通过 → 标为完成
                    </button>
                  )}
                  {lgActionNotice && (
                    <span className="text-[11px] font-mono text-accent">{lgActionNotice}</span>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleEntryRead(selected)}
                    disabled={writeUnconfirmed || pendingIds.has(selected.id)}
                    data-testid="inbox-mark-read"
                    className="btn cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg-soft"
                  >
                    <CheckCircle2 size={12} />{" "}
                    {selected.read ? t.inbox.markUnread : t.inbox.markRead}
                  </button>

                  {selected.source === "cloud_inbox" && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCloudEntry(selected)}
                      data-testid="inbox-delete-item"
                      className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-err/40 bg-err/10 px-2.5 py-1.5 text-xs text-err hover:bg-err/20"
                    >
                      <Trash2 size={12} /> 删除
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-ink-mute text-sm">
                <Bell size={32} className="mb-2 opacity-60" />
                {t.inbox.emptyCategory}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
