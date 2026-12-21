/*
@cypher schema=1 source_sha256=ea61a5457dc4543fbbfdcf66d1c43fd157933715b3f68c6ef221558ef757a2aa
MERGE (self:File {path:"frontend/src/app/(app)/inbox/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage",kind:"component"})
MERGE (notifApi:File {path:"frontend/src/lib/notifications/notificationsApi.ts"})
MERGE (notifTypes:File {path:"frontend/src/types/notifications.ts"})
MERGE (realMode:File {path:"frontend/src/mocks/real-mode.ts"})
MERGE (statusNotice:File {path:"frontend/src/components/status/StatusNotice.tsx"})
MERGE (load:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.load",kind:"function"})
MERGE (toggle:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.toggleRead",kind:"function"})
MERGE (generation:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.requestGeneration",kind:"state"})
MERGE (pending:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.pendingToggleIds",kind:"state"})
MERGE (admission:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.mutationAdmission",kind:"state"})
MERGE (unconfirmed:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.writeUnconfirmed",kind:"state"})
MERGE (unconfirmedRef:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.unconfirmedWrite",kind:"state"})
MERGE (snapshotRead:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.snapshotRead",kind:"state"})
MERGE (markUnconfirmed:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.markUnconfirmed",kind:"function"})
MERGE (reconcile:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.reconcile",kind:"function"})
MERGE (storage:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::InboxPage.onStorage",kind:"function"})
MERGE (storageKeys:Symbol {id:"frontend/src/app/(app)/inbox/page.tsx::REAL_MODE_STORAGE_KEYS",kind:"constant"})
MERGE (listNotifications:Symbol {id:"frontend/src/lib/notifications/notificationsApi.ts::listNotifications",kind:"function"})
MERGE (markRead:Symbol {id:"frontend/src/lib/notifications/notificationsApi.ts::markRead",kind:"function"})
MERGE (markUnread:Symbol {id:"frontend/src/lib/notifications/notificationsApi.ts::markUnread",kind:"function"})
MERGE (self)-[:DEFINES]->(page)
MERGE (page)-[:DEFINES]->(load)
MERGE (page)-[:DEFINES]->(toggle)
MERGE (page)-[:DEFINES]->(generation)
MERGE (page)-[:DEFINES]->(pending)
MERGE (page)-[:DEFINES]->(admission)
MERGE (page)-[:DEFINES]->(unconfirmed)
MERGE (page)-[:DEFINES]->(unconfirmedRef)
MERGE (page)-[:DEFINES]->(snapshotRead)
MERGE (page)-[:DEFINES]->(markUnconfirmed)
MERGE (page)-[:DEFINES]->(reconcile)
MERGE (page)-[:DEFINES]->(storage)
MERGE (self)-[:DEFINES]->(storageKeys)
MERGE (self)-[:IMPORTS]->(notifApi)
MERGE (self)-[:IMPORTS]->(notifTypes)
MERGE (self)-[:IMPORTS]->(realMode)
MERGE (self)-[:IMPORTS]->(statusNotice)
MERGE (load)-[:CALLS]->(listNotifications)
MERGE (toggle)-[:CALLS]->(markRead)
MERGE (toggle)-[:CALLS]->(markUnread)
MERGE (load)-[:READS]->(generation)
MERGE (load)-[:WRITES]->(generation)
MERGE (load)-[:WRITES]->(pending)
MERGE (load)-[:WRITES]->(admission)
MERGE (load)-[:READS]->(unconfirmedRef)
MERGE (load)-[:WRITES]->(snapshotRead)
MERGE (toggle)-[:READS]->(generation)
MERGE (toggle)-[:WRITES]->(generation)
MERGE (toggle)-[:READS]->(pending)
MERGE (toggle)-[:WRITES]->(pending)
MERGE (toggle)-[:READS]->(admission)
MERGE (toggle)-[:WRITES]->(admission)
MERGE (toggle)-[:CALLS]->(markUnconfirmed)
MERGE (storage)-[:WRITES]->(generation)
MERGE (storage)-[:WRITES]->(pending)
MERGE (storage)-[:WRITES]->(admission)
MERGE (storage)-[:CALLS]->(markUnconfirmed)
MERGE (storage)-[:READS]->(pending)
MERGE (storage)-[:WRITES]->(snapshotRead)
MERGE (storage)-[:READS]->(storageKeys)
MERGE (markUnconfirmed)-[:WRITES]->(admission)
MERGE (markUnconfirmed)-[:WRITES]->(unconfirmedRef)
MERGE (markUnconfirmed)-[:WRITES]->(unconfirmed)
MERGE (markUnconfirmed)-[:WRITES]->(snapshotRead)
MERGE (reconcile)-[:READS]->(pending)
MERGE (reconcile)-[:CALLS]->(load)
@endcypher
*/
"use client";

// =====================================================================
// /inbox — 收件箱 (per 2026-11-17 接真实后端通知 API)
//   数据源: 真实后端 GET /api/v1/notifications (realFetch, real-mode)
//   三态 (per 2026-11-16 清 seed/mock 显示入口纪律):
//     - real-mode 未开启 / 后端不可达 → StatusNotice "未接入" + 原因
//     - 401/403 → StatusNotice "未授权"
//     - 成功且空 → 诚实空态
//   绝不回落 MOCK_NOTIFS 冒充真实数据。
//   已读/未读: PATCH /api/v1/notifications/{id} (乐观更新 + 失败回滚)
// =====================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCircle2, GitBranch, RefreshCw } from "lucide-react";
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
  StatusNotice,
  inferNoticeState,
  type NoticeState,
} from "@/components/status/StatusNotice";
import { useTranslation } from "@/lib/i18n";
import { useCollaborationCoordinator } from "@/lib/exclusion/collaborationCoordinator";
import Link from "next/link";

type Category = "all" | "unread" | "mention" | "audit" | "comment" | "notice";
type ItemBadgeKind = "review" | "comment" | "notice";
const CATEGORY_IDS = ["all", "unread", "mention", "audit", "comment", "notice"] as const;

const TYPE_TO_CATEGORY: Record<string, Category> = {
  all: "all",
  unread: "unread",
  audit: "audit",
  review: "all",
  comment: "comment",
  notice: "notice",
  feedback: "notice",
  context: "notice",
  search: "all",
  chat: "all",
};

function resolveInitialCategory(): Category {
  if (typeof window === "undefined") return "all";
  const typeParam = new URLSearchParams(window.location.search).get("type")?.toLowerCase() ?? "";
  return TYPE_TO_CATEGORY[typeParam] ?? "all";
}

// 列表单条徽标映射: 优先按 kind 特征词, 兜底按 subject/body 文本
function categoryOf(n: Notification): ItemBadgeKind {
  const text = `${n.kind} ${n.subject} ${n.body}`;
  if (/review|评审|PR\b/i.test(text)) return "review";
  if (/comment|评论/i.test(text)) return "comment";
  return "notice";
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/** created_at → 紧凑相对时间 (按当前语言, 无依赖) */
function relativeTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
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

const REAL_MODE_STORAGE_KEYS = new Set(["real_api_key", "real_api_base", "use_real_api"]);

export default function InboxPage() {
  const { t, tx, language } = useTranslation();
  const exclusionConflicts = useCollaborationCoordinator((s) => s.conflicts);
  const resolveExclusionConflict = useCollaborationCoordinator((s) => s.resolveConflict);
  const unreadExclusionConflicts = useMemo(
    () => exclusionConflicts.filter((c) => c.status === "unread"),
    [exclusionConflicts],
  );
  const [notifs, setNotifs] = useState<ReadonlyArray<Notification>>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<unknown>(null);
  const [activeCategory, setActiveCategory] = useState<Category>(resolveInitialCategory);
  useEffect(() => {
    setActiveCategory(resolveInitialCategory());
  }, []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [writeUnconfirmed, setWriteUnconfirmed] = useState(false);
  const [snapshotRead, setSnapshotRead] = useState(false);
  // An authorization failure retires all requests that could restore old data.
  const requestGeneration = useRef(0);
  // This ref closes the interval before a retired view has re-rendered.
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
    setNotifs([]);
    setSelectedId(null);
    setLoadState("loading");
    setLoadError(null);
    setSnapshotRead(false);
    // 未配置 real-mode → 诚实未接入 (不发请求, 原因直接给用户)
    if (!getRealModeState().enabled) {
      setLoadError(new NotificationsApiError("real-mode 未开启", "real_mode_disabled"));
      setLoadState("error");
      return;
    }
    try {
      // 一次拉满当前单页上限 (后端 limit clamp 1..=200), 不做分页 UI
      const data = await listNotifications({ limit: 200 });
      if (generation !== requestGeneration.current) return;
      mutationAdmission.current = !unconfirmedWrite.current;
      setSnapshotRead(unconfirmedWrite.current);
      setNotifs(data);
      setLoadState("ready");
      setSelectedId((prev) =>
        prev && data.some((n) => n.id === prev) ? prev : (data[0]?.id ?? null),
      );
    } catch (err) {
      if (generation !== requestGeneration.current) return;
      mutationAdmission.current = false;
      setNotifs([]);
      setSelectedId(null);
      setLoadError(err);
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && !REAL_MODE_STORAGE_KEYS.has(event.key)) return;
      if (event.storageArea) {
        try {
          if (event.storageArea !== window.localStorage) return;
        } catch {
          // If storage access is unavailable, retire the view rather than trusting it.
        }
      }
      mutationAdmission.current = false;
      requestGeneration.current += 1;
      if (pendingToggleIds.current.size > 0) markUnconfirmed();
      pendingToggleIds.current.clear();
      setPendingIds(new Set());
      setNotifs([]);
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

  const reconcile = () => {
    // A still-running write can commit after a read; wait until it has settled.
    if (pendingToggleIds.current.size === 0) void load();
  };

  // 已读/未读切换: 乐观更新 + 失败回滚 (真实 API)
  const toggleRead = async (n: Notification) => {
    if (!mutationAdmission.current || loadState !== "ready" || pendingToggleIds.current.has(n.id)) return;
    const generation = requestGeneration.current;
    pendingToggleIds.current.add(n.id);
    setPendingIds(new Set(pendingToggleIds.current));
    const nextRead = !n.read;
    setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: nextRead } : x)));
    try {
      const updated = nextRead ? await markRead(n.id) : await markUnread(n.id);
      if (generation !== requestGeneration.current) return;
      // 以真实后端响应为准对齐
      setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: updated.read } : x)));
    } catch (err) {
      if (generation !== requestGeneration.current) return;
      if (err instanceof NotificationsApiError && err.code === "unauthorized") {
        mutationAdmission.current = false;
        requestGeneration.current += 1;
        if (pendingToggleIds.current.size > 1) markUnconfirmed();
        pendingToggleIds.current.clear();
        setPendingIds(new Set());
        setNotifs([]);
        setSelectedId(null);
        setSnapshotRead(false);
        setLoadError(err);
        setLoadState("error");
        return;
      }
      // Restore only the displayed value. The server may already have committed.
      markUnconfirmed();
      setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: n.read } : x)));
    } finally {
      if (generation === requestGeneration.current) {
        pendingToggleIds.current.delete(n.id);
        setPendingIds(new Set(pendingToggleIds.current));
      }
    }
  };

  const categoryLabel = (cat: Category | ItemBadgeKind): string => {
    switch (cat) {
      case "unread": return t.inbox.categoryUnread;
      case "mention": return t.inbox.categoryMentionUnavailable;
      case "audit": return t.inbox.categoryAuditUnavailable;
      case "review": return t.inbox.categoryReview;
      case "comment": return t.inbox.categoryComment;
      case "notice": return t.inbox.categoryNotice;
      default: return t.inbox.categoryAll;
    }
  };

  const categoryUnavailableReason = (cat: Category): string | null => {
    if (cat === "mention") return t.inbox.categoryMentionHint;
    if (cat === "audit") return t.inbox.categoryAuditHint;
    return null;
  };

  const visible = activeCategory === "all"
    ? notifs
    : activeCategory === "unread"
      ? notifs.filter((n) => !n.read)
      : notifs.filter((n) => categoryOf(n) === activeCategory);
  const unread = notifs.filter((n) => !n.read).length;
  const selected = notifs.find((n) => n.id === selectedId) ?? visible[0] ?? null;

  // 三态映射 (未接入 / 未授权 / 空 + 加载/失败)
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
    if (loadError instanceof NotificationsApiError && loadError.code === "real_mode_disabled") {
      const hint = language === "ja"
        ? "このワークスペースでは通知サービスがまだ接続されていません。接続設定を確認のうえ再試行してください。"
        : language === "en"
          ? "The notification service is not connected for this workspace yet. Please contact your administrator or retry once connected."
          : "当前工作区尚未连接通知服务，暂时无法同步消息通知。请联系管理员配置服务连接后重试。";
      notice = { state: "disconnected", title: t.inbox.disconnectedTitle, hint };
    } else {
      const inferred = loadError instanceof NotificationsApiError && loadError.code === "unauthorized"
        ? "unauthorized"
        : inferNoticeState(loadError);
      if (inferred === "unauthorized") {
        notice = { state: "unauthorized", title: t.inbox.unauthorizedTitle, hint: t.inbox.unauthorizedHint };
      } else if (inferred === "disconnected") {
        notice = { state: "disconnected", title: t.inbox.disconnectedTitle, hint: t.inbox.disconnectedHint };
      } else {
        notice = { state: "failed", title: t.inbox.loadFailedTitle, hint: t.inbox.loadFailedHint };
      }
    }
  } else if (notifs.length === 0) {
    notice = { state: "empty", title: t.inbox.emptyTitle, hint: t.inbox.emptyHint };
  }

  return (
    <div className="flex h-full flex-col bg-bg" data-testid="inbox-page">
      {/* 头部: 全局 / 收件箱 */}
      <header className="border-b-2 border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-ink-dim">{t.inbox.global}</span>
          <span className="text-ink-dim">/</span>
          <h1 className="font-black text-ink">{t.pageTitles["/inbox"].title}</h1>
          {loadState === "ready" && (
            <span
              className="anime-hud-tag"
              data-testid="inbox-unread-count"
            >
              {unread}
            </span>
          )}
        </div>
      </header>

      {/* 分类 tabs (对齐新版 Inbox.dc.html: 未读 · @我 · 审计 · 评论 · 通知 + 全部重置) */}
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
                "ui-3d-tab px-3 py-2 text-sm border-b-2 -mb-px transition-all",
                isUnavailable
                  ? "border-transparent text-ink-mute opacity-60 cursor-not-allowed"
                  : isActive
                    ? "border-accent text-accent font-semibold"
                    : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {categoryLabel(cat)}
            </button>
          );
        })}
      </div>

      {/* 跨模块多人协作冲突聚合 (Exclusion Coordinator → Inbox) */}
      {unreadExclusionConflicts.length > 0 && (
        <section
          data-testid="inbox-exclusion-conflicts"
          className="border-b border-warn/40 bg-warn/10 px-4 py-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-warn">
              多人协作冲突待裁决（{unreadExclusionConflicts.length}）
            </span>
            <Link
              href="/team"
              className="text-[11px] font-medium text-accent hover:underline"
            >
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
                    服务端 r{c.serverRevision.revision} ({c.serverRevision.actorName}) vs 并发提案 ({c.incomingProposal.actorName}: {c.incomingProposal.summary})
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`inbox-resolve-conflict-${c.conflictId}`}
                  onClick={() => resolveExclusionConflict(c.conflictId, "keep_server")}
                  className="rounded border border-warn/50 bg-warn/15 px-2 py-1 text-[11px] font-medium text-warn hover:bg-warn/25 shrink-0"
                >
                  保留服务端并标为已裁决
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loadState === "ready" && writeUnconfirmed && (
        <div className="space-y-2 border-b border-line p-3" data-testid="inbox-write-unconfirmed">
          <StatusNotice
            state="failed"
            title={language === "ja" ? "更新結果を確認できません" : language === "en" ? "Update result unconfirmed" : "写入结果待确认"}
            hint={snapshotRead
              ? language === "ja"
                ? "現在のスナップショットを読み込みましたが、以前の更新はその後に完了する可能性があります。結果は未確認のため、更新は無効です。"
                : language === "en"
                  ? "The current snapshot was read, but the earlier update may complete later. Its result remains unconfirmed and updates are disabled."
                  : "已读取当前快照，但此前写入可能在读取后才完成；结果仍未确认，写入暂不可用。"
              : language === "ja"
                ? "表示のみ元に戻しました。サーバーで更新済みの可能性があります。現在のスナップショットを読んでも結果は未確認のままです。"
                : language === "en"
                  ? "Only the displayed state was restored. The server may have applied the update. A snapshot cannot confirm its final result."
                  : "仅恢复了显示状态；服务端可能已完成写入。读取当前快照后，结果仍待确认。"}
          />
          <button
            type="button"
            onClick={reconcile}
            disabled={pendingIds.size > 0}
            data-testid="inbox-reconcile"
            className="btn cel-btn-3d inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg-soft disabled:opacity-50"
          >
            <RefreshCw size={12} /> {language === "ja" ? "現在の状態を読み込む" : language === "en" ? "Read current snapshot" : "读取当前快照"}
          </button>
          {pendingIds.size > 0 && (
            <p className="text-xs text-ink-mute">
              {language === "ja" ? "他の更新が完了するまでお待ちください。" : language === "en" ? "Waiting for other updates to finish." : "正在等待其他更新结束。"}
            </p>
          )}
        </div>
      )}

      {notice ? (
        // 未接入 / 未授权 / 加载 / 失败 / 空 — 诚实展示, 绝不回落 mock
        <div className="flex flex-1 min-h-0 items-center justify-center p-4">
          <div className="w-full max-w-md space-y-2">
            <StatusNotice state={notice.state} title={notice.title} hint={notice.hint} />
            {loadState === "error" && loadError != null && (
              <p className="text-[10px] font-mono text-ink-mute break-all" data-testid="inbox-error-detail">
                {t.inbox.errorDetailLabel}: {errText(loadError)}
              </p>
            )}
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
          </div>
        </div>
      ) : (
        /* 列表 + 详情 */
        <div className="flex flex-1 min-h-0">
          {/* 消息列表 */}
          <ul className="w-96 shrink-0 border-r border-line overflow-y-auto [perspective:900px]" data-testid="inbox-list">
            {visible.map((n) => {
              const cat = categoryOf(n);
              return (
                <li
                  key={n.id}
                  data-testid={`inbox-item-${n.id}`}
                  onClick={() => setSelectedId(n.id)}
                  className={clsx(
                    "px-4 py-3 border-b border-line/60 cursor-pointer transition-all duration-150",
                    selectedId === n.id
                      ? "bg-accent/5 border-l-2 border-l-accent shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_3px_0_0_var(--cel-ink)]"
                      : "hover:bg-bg-soft/60 hover:translate-x-0.5",
                    n.read && "opacity-60",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className={clsx(
                      "text-[10px] px-1.5 py-0.5 rounded border shrink-0",
                      cat === "review" ? "bg-accent/10 text-accent border-accent/40" :
                      cat === "comment" ? "bg-info/10 text-info border-info/40" : "bg-bg-soft text-ink-dim border-line",
                    )}>
                      {categoryLabel(cat)}
                    </span>
                    <span className="font-mono text-xs font-semibold text-ink truncate flex-1">{n.subject}</span>
                    {!n.read && <span className="size-1.5 rounded-full bg-accent shrink-0" />}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-dim truncate">{n.body}</span>
                    <span className="text-[10px] font-mono text-ink-mute shrink-0">{relativeTime(n.created_at, language)}</span>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* 详情面板 */}
          <aside className="flex-1 min-w-0 overflow-y-auto p-4">
            {selected ? (
              <div data-testid="inbox-detail" className="card rounded-xl p-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={clsx(
                    "text-[10px] px-1.5 py-0.5 rounded border",
                    categoryOf(selected) === "review" ? "bg-accent/10 text-accent border-accent/40" :
                    categoryOf(selected) === "comment" ? "bg-info/10 text-info border-info/40" : "bg-bg-soft text-ink-dim border-line",
                  )}>
                    {categoryLabel(categoryOf(selected))} · {relativeTime(selected.created_at, language)}
                  </span>
                  <span className="font-mono text-xs text-ink-mute">{selected.actor_name ? tx(t.inbox.fromActor, { name: selected.actor_name }) : selected.actor_id}</span>
                </div>
                <h2 className="mt-2 text-base font-bold text-ink">{selected.subject}</h2>
                <p className="mt-2 text-sm text-ink-dim leading-relaxed">{selected.body}</p>
                <div className="mt-4 flex items-center gap-2">
                  {selected.subject_url && (
                    <a
                      href={selected.subject_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="inbox-open-branch"
                      className="btn-primary cel-btn-3d flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
                    >
                      <GitBranch size={12} /> {t.inbox.openInBranch}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleRead(selected)}
                    disabled={writeUnconfirmed || pendingIds.has(selected.id)}
                    data-testid="inbox-mark-read"
                    className="btn cel-btn-3d flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-line text-ink-dim hover:bg-bg-soft"
                  >
                    <CheckCircle2 size={12} /> {selected.read ? t.inbox.markUnread : t.inbox.markRead}
                  </button>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-ink-mute text-sm">
                <Bell size={32} className="mb-2" /> {t.inbox.emptyCategory}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
